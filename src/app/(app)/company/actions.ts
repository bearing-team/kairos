"use server";

import { revalidatePath } from "next/cache";
import { refreshMatches, type RefreshResult } from "@/server/matching/run";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/server/db";
import { requireUser } from "@/server/session";
import { REGIONS } from "@/lib/company";
import { FACT_KINDS } from "@/lib/companyProfile";

export type FormState = { ok?: boolean; message?: string; errors?: Record<string, string> } | null;

const optText = z
  .string()
  .trim()
  .transform((v) => (v ? v : null));
const list = z
  .string()
  .trim()
  .transform((v) => [...new Set(v.split(/[,\n]/).map((s) => s.trim()).filter(Boolean))]);
const optInt = (min: number, max: number, msg: string) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (!v) return null;
      const n = Number(v);
      if (!Number.isInteger(n) || n < min || n > max) {
        ctx.addIssue({ code: "custom", message: msg });
        return z.NEVER;
      }
      return n;
    });

function toErrors(e: z.ZodError) {
  return Object.fromEntries(e.issues.map((i) => [String(i.path[0]), i.message]));
}
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

// ── 기본 정보 ─────────────────────────────

const companySchema = z.object({
  name: z.string().trim().min(1, "법인명을 입력해 주세요"),
  industryLabel: optText,
  foundedAt: z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (!v) return null;
      const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!m) {
        ctx.addIssue({ code: "custom", message: "날짜 형식이 맞지 않아요" });
        return z.NEVER;
      }
      return new Date(`${v}T00:00:00+09:00`); // KST 자정
    }),
  region: z.union([z.enum(REGIONS), z.literal("")]).transform((v) => v || null),
  bizType: z.union([z.enum(["corporation", "individual"]), z.literal("")]).transform((v) => v || null),
  ksicCodes: list,
  certifications: list,
  headcount: optInt(0, 100000, "인원은 0 이상 정수로 입력해 주세요"),
  revenueBand: optText,
  ceoBirthYear: optInt(1900, new Date().getFullYear(), "출생 연도를 4자리로 입력해 주세요"),
  description: optText,
  address: optText,
  ceoName: optText,
  contactName: optText,
  contactDept: optText,
  contactTitle: optText,
  contactPhone: optText,
  contactTel: optText,
  contactEmail: z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (!v) return null;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
        ctx.addIssue({ code: "custom", message: "이메일 형식이 맞지 않아요" });
        return z.NEVER;
      }
      return v;
    }),
});

export async function saveCompany(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const parsed = companySchema.safeParse(Object.fromEntries([...Object.keys(companySchema.shape)].map((k) => [k, str(fd, k)])));
  if (!parsed.success) return { ok: false, message: "입력값을 확인해 주세요", errors: toErrors(parsed.error) };
  await prisma.company.update({ where: { id: me.companyId }, data: parsed.data });
  const r = await refreshMatches(); // 설립일·소재지가 바뀌면 하드필터 결과도 바뀐다
  revalidatePath("/", "layout");
  return { ok: true, message: `저장했어요${refreshNote(r)} · 이미 매긴 적합도 점수는 그대로예요` };
}

// ── 아이템 카드 ───────────────────────────

const itemSchema = z.object({
  name: z.string().trim().min(1, "아이템 이름을 입력해 주세요"),
  problem: optText,
  solution: optText,
  customer: optText,
  differentiation: optText,
  traction: optText,
  links: list.pipe(z.array(z.url("링크는 http로 시작하는 주소로 입력해 주세요"))),
});

export async function saveItemCard(id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const parsed = itemSchema.safeParse(Object.fromEntries([...Object.keys(itemSchema.shape)].map((k) => [k, str(fd, k)])));
  if (!parsed.success) return { ok: false, message: "입력값을 확인해 주세요", errors: toErrors(parsed.error) };
  if (id) {
    const r = await prisma.itemCard.updateMany({ where: { id, companyId: me.companyId }, data: parsed.data });
    if (r.count === 0) return { ok: false, message: "이미 지워졌거나 찾을 수 없는 아이템이에요" };
  } else {
    await prisma.itemCard.create({ data: { ...parsed.data, companyId: me.companyId } });
  }
  revalidatePath("/company");
  redirect("/company?tab=items");
}

export async function deleteItemCard(id: string) {
  const me = await requireUser();
  await prisma.itemCard.deleteMany({ where: { id, companyId: me.companyId } }); // 이미 지워졌으면 그대로 목록으로
  revalidatePath("/company");
  redirect("/company?tab=items");
}

// ── 제외 규칙 ─────────────────────────────

const ruleSchema = z.object({
  kind: z.enum(["keyword", "region", "target", "industry"], { message: "종류를 골라 주세요" }),
  value: z.string().trim().min(1, "값을 입력해 주세요").max(100),
  note: optText,
});

export async function addExclusionRule(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const parsed = ruleSchema.safeParse({ kind: str(fd, "kind"), value: str(fd, "value"), note: str(fd, "note") });
  if (!parsed.success) return { ok: false, message: "입력값을 확인해 주세요", errors: toErrors(parsed.error) };
  const same = await prisma.exclusionRule.findFirst({
    where: { companyId: me.companyId, kind: parsed.data.kind, value: { equals: parsed.data.value, mode: "insensitive" } },
    select: { id: true },
  });
  if (same) return { ok: false, message: "이미 있는 규칙이에요", errors: { value: "같은 종류·값의 규칙이 이미 있어요" } };
  await prisma.exclusionRule.create({ data: { ...parsed.data, companyId: me.companyId } });
  const r = await refreshMatches();
  revalidatePath("/", "layout");
  return { ok: true, message: `규칙을 추가했어요${refreshNote(r)}` };
}

export async function deleteExclusionRule(id: string): Promise<FormState> {
  const me = await requireUser();
  const r = await prisma.exclusionRule.deleteMany({ where: { id, companyId: me.companyId } });
  const refreshed = await refreshMatches();
  revalidatePath("/", "layout");
  return r.count ? { ok: true, message: `규칙을 지웠어요${refreshNote(refreshed)}` } : { ok: true, message: "이미 지워진 규칙이에요" };
}

// ── 실적·재무 ─────────────────────────────

const factSchema = z.object({
  kind: z.enum(FACT_KINDS, { message: "종류를 골라 주세요" }),
  label: z.string().trim().min(1, "항목을 입력해 주세요").max(60, "항목은 60자까지예요"),
  value: z.string().trim().min(1, "값을 입력해 주세요").max(500, "값은 500자까지예요"),
  asOf: optText.pipe(z.string().max(40, "기준 시점은 40자까지예요").nullable()),
  note: optText.pipe(z.string().max(200, "메모는 200자까지예요").nullable()),
});

/** 실적·재무 한 줄 추가·고치기. id가 있으면 고친다 (내 회사 것만) */
export async function saveFact(id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const parsed = factSchema.safeParse(Object.fromEntries([...Object.keys(factSchema.shape)].map((k) => [k, str(fd, k)])));
  if (!parsed.success) return { ok: false, message: "입력값을 확인해 주세요", errors: toErrors(parsed.error) };
  if (id) {
    const r = await prisma.companyFact.updateMany({ where: { id, companyId: me.companyId }, data: { ...parsed.data, updatedById: me.id } });
    if (r.count === 0) return { ok: false, message: "이미 지워졌거나 찾을 수 없는 줄이에요" };
  } else {
    await prisma.companyFact.create({ data: { ...parsed.data, companyId: me.companyId, updatedById: me.id } });
  }
  revalidatePath("/company");
  return { ok: true, message: id ? "고쳤어요" : "추가했어요. 다음 초안부터 근거로 써요" };
}

export async function deleteFact(id: string): Promise<FormState> {
  const me = await requireUser();
  await prisma.companyFact.deleteMany({ where: { id, companyId: me.companyId } });
  revalidatePath("/company");
  return { ok: true, message: "지웠어요" };
}

function refreshNote(r: RefreshResult) {
  const parts = [r.excluded ? `${r.excluded}건 새로 제외` : null, r.restored ? `${r.restored}건 다시 추천` : null].filter(Boolean);
  return parts.length ? ` · 공고 ${parts.join(", ")}` : "";
}
