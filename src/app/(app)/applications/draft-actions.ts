"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser, type CurrentUser } from "@/server/session";
import { lockApplication, lockDraft, type Db } from "@/server/reviewState";
import { applySuggestionFor } from "@/server/suggestions";
import { notifyCanceled } from "@/server/reviews";
import { prisma } from "@/server/db";
import { llmConfigured } from "@/server/llm";
import { transition } from "@/server/applications";
import { activeDraft, createDraft } from "@/server/drafting/run";
import { runInBackground } from "@/server/jobs/background";
import { charCount, extractChecks } from "@/lib/needsCheck";
import { STALE_MS } from "@/lib/draftWork";
import { isWebChoice, isWebMeta } from "@/lib/autofill/webDraft";

/** conflict: 편집을 시작한 뒤 다른 사람이 저장한 지금 내용 (저장하지 않았다) */
export type DraftActionState = { ok: boolean; message: string; conflict?: { current: string } } | null;

// 초안·섹션·서류는 모두 내 회사 것만
const mine = (me: CurrentUser) => ({ application: { companyId: me.companyId } });
const mySection = (me: CurrentUser) => ({ draft: mine(me) });

/** 초안 (다시) 만들기 = 새 버전. 아직 검토 단계면 '초안 작성 중'으로 옮긴다 */
export async function startDraft(applicationId: string, _prev: DraftActionState): Promise<DraftActionState> {
  const user = await requireUser();
  const app = await prisma.application.findFirst({ where: { id: applicationId, companyId: user.companyId }, select: { status: true } });
  if (!app) return { ok: false, message: "공고를 찾지 못했어요" };
  if (app.status === "excluded") return { ok: false, message: "제외한 공고예요. 다시 검토하기를 먼저 눌러 주세요" };
  if (app.status === "new" || app.status === "triage" || app.status === "interested") {
    // 상태를 옮기면 초안이 없을 때 transition이 바로 만든다
    const r = await transition(applicationId, "drafting", { userId: user.id, companyId: user.companyId });
    if (!r.ok) return { ok: false, message: r.message };
    if (await activeDraft(applicationId)) {
      revalidatePath("/", "layout");
      return { ok: true, message: "첨부 양식을 받아 초안을 쓰기 시작했어요" };
    }
  }
  const { id, created, canceledReviews } = await createDraft(applicationId, user.id);
  if (!created) return { ok: false, message: "초안을 만드는 중이에요. 끝나면 다시 눌러 주세요" };
  await notifyCanceled(canceledReviews, user.id);
  await runInBackground({ kind: "draft-run", draftId: id });
  revalidatePath("/", "layout");
  return { ok: true, message: "첨부 양식을 받아 초안을 쓰기 시작했어요" };
}

const SaveSchema = z.object({ content: z.string().max(50_000), base: z.string().max(50_000).nullable() });
const normalize = (v: string) => v.replace(/\r\n/g, "\n");

/**
 * 사람이 고친 본문 저장. 확인 필요 목록은 본문에서 다시 센다.
 * base = 편집을 시작할 때 본 내용. 그 사이 다른 사람(또는 AI)이 바꿨으면 덮어쓰지 않고 지금 내용을 돌려준다
 */
export async function saveSection(sectionId: string, _prev: DraftActionState, fd: FormData): Promise<DraftActionState> {
  const user = await requireUser();
  const base = fd.get("base");
  const parsed = SaveSchema.safeParse({ content: String(fd.get("content") ?? ""), base: typeof base === "string" ? base : null });
  if (!parsed.success) return { ok: false, message: "본문이 너무 길어요" };
  const target = await prisma.draftSection.findFirst({ where: { id: sectionId, ...mySection(user) }, select: { draftId: true } });
  if (!target) return { ok: false, message: "섹션을 찾지 못했어요" };
  const content = normalize(parsed.data.content).trim();
  const saved = await prisma.$transaction(async (tx) => {
    await lockDraft(tx, target.draftId); // 리뷰 결과 저장과 겹치지 않게
    const s = await tx.draftSection.findUniqueOrThrow({ where: { id: sectionId }, select: { status: true, updatedAt: true, content: true } });
    if (s.status === "generating" && Date.now() - s.updatedAt.getTime() < STALE_MS) return "busy" as const;
    if (parsed.data.base !== null && normalize(parsed.data.base) !== s.content && content !== s.content) return { current: s.content };
    if (content === s.content) return "same" as const;
    await tx.draftSection.update({
      where: { id: sectionId },
      data: { content, needsCheck: extractChecks(content), generatedBy: "human", status: content ? "done" : "empty", error: null },
    });
    return "saved" as const;
  });
  if (saved === "busy") return { ok: false, message: "AI가 이 섹션을 쓰는 중이에요. 끝나면 저장해 주세요" };
  if (typeof saved === "object") return { ok: false, message: "그 사이 다른 사람이 이 섹션을 고쳤어요", conflict: saved };
  if (saved === "same") return { ok: true, message: "바뀐 내용이 없어요" };
  revalidatePath("/applications/[id]/draft", "page");
  return { ok: true, message: `저장했어요 (${charCount(content).toLocaleString("ko-KR")}자)` };
}

const INSTRUCTIONS = {
  again: undefined,
  detail: "더 구체적으로 써 줘. 회사 프로필과 아이템 카드의 내용을 더 많이 활용하되, 없는 사실은 여전히 【확인 필요: …】로 남겨.",
  shorter: "지금보다 30% 정도 짧게, 핵심만 남겨서 써 줘.",
  criteria: "공고의 평가 기준이 이 섹션에서 더 분명히 드러나게 다시 써 줘.",
} as const;

export async function regenerateSection(sectionId: string, mode: keyof typeof INSTRUCTIONS): Promise<DraftActionState> {
  const user = await requireUser();
  if (!llmConfigured()) return { ok: false, message: "ANTHROPIC_API_KEY가 없어 다시 쓸 수 없어요" };
  if (!(mode in INSTRUCTIONS)) return { ok: false, message: "요청이 올바르지 않아요" };
  const s = await prisma.draftSection.findFirst({ where: { id: sectionId, ...mySection(user) }, select: { draftId: true, status: true, updatedAt: true } });
  if (!s) return { ok: false, message: "섹션을 찾지 못했어요" };
  if (s.status === "generating" && Date.now() - s.updatedAt.getTime() < STALE_MS) return { ok: false, message: "이미 쓰는 중이에요" };
  await prisma.draftSection.update({ where: { id: sectionId }, data: { status: "generating", error: null } });
  await runInBackground({ kind: "draft-sections", draftId: s.draftId, sectionIds: [sectionId], instruction: INSTRUCTIONS[mode] });
  revalidatePath("/applications/[id]/draft", "page");
  return { ok: true, message: "다시 쓰는 중이에요" };
}

/** 비어 있거나 실패한 섹션만 이어서 쓰기 */
export async function generateMissing(draftId: string, _prev: DraftActionState): Promise<DraftActionState> {
  const user = await requireUser();
  if (!llmConfigured()) return { ok: false, message: "ANTHROPIC_API_KEY가 없어 초안을 쓸 수 없어요" };
  // 서버가 중간에 꺼져 '쓰는 중'으로 멈춘 섹션은 먼저 풀어 준다 (글이 있으면 그대로 두고 done)
  const stale = { draftId, status: "generating" as const, updatedAt: { lt: new Date(Date.now() - STALE_MS) }, ...mySection(user) };
  await prisma.draftSection.updateMany({ where: { ...stale, content: "" }, data: { status: "failed", error: "중간에 멈췄어요" } });
  await prisma.draftSection.updateMany({ where: stale, data: { status: "done" } });
  // 내용이 있는 섹션은 덮어쓰지 않는다 (needsWriting과 같은 조건)
  const n = await prisma.draftSection.count({ where: { draftId, status: { in: ["empty", "failed"] }, content: "", ...mySection(user) } });
  if (!n) return { ok: false, message: "쓸 섹션이 없어요" };
  await prisma.draft.update({ where: { id: draftId }, data: { status: "generating" } });
  await runInBackground({ kind: "draft-sections", draftId });
  revalidatePath("/applications/[id]/draft", "page");
  return { ok: true, message: `${n}개 섹션을 쓰는 중이에요` };
}

/**
 * 준비 단계에서 실패하거나 멈춘 초안을 같은 버전으로 다시 만든다 (버전이 계속 늘지 않게).
 * 최신 버전이고 글이 있는 섹션이 없을 때만 (있으면 빈 섹션 쓰기로). 지원 → 초안 순서로 잠그고 다시 본다
 */
export async function retryDraft(draftId: string, _prev: DraftActionState): Promise<DraftActionState> {
  const user = await requireUser();
  const d = await prisma.draft.findFirst({ where: { id: draftId, ...mine(user) }, select: { applicationId: true } });
  if (!d) return { ok: false, message: "초안을 찾지 못했어요" };
  const error = await prisma.$transaction(async (tx) => {
    await lockApplication(tx, d.applicationId);
    await lockDraft(tx, draftId);
    const latest = await tx.draft.findFirst({
      where: { applicationId: d.applicationId },
      orderBy: { version: "desc" },
      select: { id: true, status: true, updatedAt: true, _count: { select: { sections: { where: { OR: [{ content: { not: "" } }, { comments: { some: {} } }] } } } } },
    });
    if (latest?.id !== draftId) return "이전 버전이에요. 최신 버전에서 해 주세요";
    const stuck = (latest.status === "preparing" || latest.status === "generating") && Date.now() - latest.updatedAt.getTime() > STALE_MS;
    if (latest.status !== "failed" && !stuck) return "이미 만드는 중이거나 다 만들었어요";
    if (latest._count.sections) return "쓴 글이나 코멘트가 있어요. 빈 섹션 초안 쓰기로 이어서 써 주세요";
    await tx.draft.update({ where: { id: draftId }, data: { status: "preparing", error: null } });
    return null;
  });
  if (error) return { ok: false, message: error };
  await runInBackground({ kind: "draft-run", draftId });
  revalidatePath("/", "layout");
  return { ok: true, message: "다시 만들고 있어요" };
}

const DOC_STATUS = ["ready", "missing", "na"] as const;

export async function setRequiredDocStatus(docId: string, status: (typeof DOC_STATUS)[number]): Promise<void> {
  const user = await requireUser();
  if (!DOC_STATUS.includes(status)) return;
  await prisma.requiredDoc.updateMany({ where: { id: docId, ...mine(user) }, data: status === "ready" ? { status, readyAt: new Date(), readyById: user.id } : { status, readyAt: null, readyById: null } });
  revalidatePath("/", "layout");
}

export async function addRequiredDoc(applicationId: string, _prev: DraftActionState, fd: FormData): Promise<DraftActionState> {
  const user = await requireUser();
  const name = String(fd.get("name") ?? "").trim().slice(0, 120);
  if (!name) return { ok: false, message: "서류 이름을 넣어 주세요" };
  if (!(await prisma.application.count({ where: { id: applicationId, companyId: user.companyId } }))) return { ok: false, message: "공고를 찾지 못했어요" };
  const order = await prisma.requiredDoc.count({ where: { applicationId } });
  try {
    await prisma.requiredDoc.create({ data: { applicationId, name, source: "manual", order } });
  } catch {
    return { ok: false, message: "이미 있는 서류예요" };
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "추가했어요" };
}

export async function removeRequiredDoc(docId: string): Promise<void> {
  const user = await requireUser();
  await prisma.requiredDoc.deleteMany({ where: { id: docId, ...mine(user) } });
  revalidatePath("/", "layout");
}

// ── 리뷰 (M5) ───────────────────────────────

const CommentSchema = z.string().trim().min(1, "내용을 넣어 주세요").max(4000, "너무 길어요");

/** 수정 제안 (GitHub의 suggested changes): text = 바꾸자는 글, base = 제안할 때 본 본문 */
export type SuggestionInput = { text: string; base: string } | null;

/** 칸이면 5000자, 섹션이면 50000자 (saveFormFields·saveSection과 같게) */
const suggestionLimit = (field: unknown) => (field ? 5000 : 50_000);
const isChoice = (field: unknown) => (field as { kind?: string } | null)?.kind === "choice";

/** 코멘트 달기. 수정 제안이 있으면 설명(body)은 비워도 된다 */
export async function addComment(sectionId: string, body: string, suggestion: SuggestionInput = null): Promise<DraftActionState> {
  const user = await requireUser();
  const text = String(body ?? "").trim();
  if (!suggestion || text) {
    const parsed = CommentSchema.safeParse(text);
    if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  }
  const s = await prisma.draftSection.findFirst({ where: { id: sectionId, ...mySection(user) }, select: { id: true, content: true, field: true } });
  if (!s) return { ok: false, message: "섹션을 찾지 못했어요" };
  let proposed: { suggestion: string; suggestionBase: string } | null = null;
  if (suggestion) {
    if (isChoice(s.field)) return { ok: false, message: "고르는 칸에는 수정 제안을 달 수 없어요. 코멘트로 남겨 주세요" };
    const next = normalize(String(suggestion.text ?? "")).trim();
    const base = normalize(String(suggestion.base ?? ""));
    const limit = suggestionLimit(s.field);
    if (next.length > limit || base.length > limit) return { ok: false, message: "제안한 글이 너무 길어요" };
    if (next === base.trim()) return { ok: false, message: "지금 글과 같아요. 바꿀 곳을 고쳐 주세요" };
    proposed = { suggestion: next, suggestionBase: base };
  }
  await prisma.reviewComment.create({ data: { sectionId, authorId: user.id, body: text, ...proposed } });
  revalidatePath("/", "layout");
  return { ok: true, message: proposed ? "수정 제안을 달았어요" : "코멘트를 달았어요" };
}

/** 수정 제안 적용. expected = 화면에서 본 지금 본문 (src/server/suggestions.ts) */
export async function applySuggestion(commentId: string, expected: string): Promise<DraftActionState> {
  const r = await applySuggestionFor(await requireUser(), String(commentId), String(expected ?? ""));
  revalidatePath("/", "layout");
  if (r.ok) return { ok: true, message: "제안을 적용했어요" };
  return { ok: false, message: r.message, ...(r.current !== undefined ? { conflict: { current: r.current } } : {}) };
}

/** 답글. 한 단계만이라 첫 코멘트에만 달 수 있다. 지우기·해결과 겹치지 않게 첫 코멘트를 잠그고 본다 */
export async function addReply(commentId: string, body: string): Promise<DraftActionState> {
  const user = await requireUser();
  const parsed = CommentSchema.safeParse(body);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const error = await prisma.$transaction(async (tx) => {
    const c = await lockComment(tx, user, commentId);
    if (!c) return "코멘트를 찾지 못했어요. 지워졌을 수 있어요";
    if (c.parentId) return "답글에는 답글을 달 수 없어요";
    if (c.resolvedAt) return "해결된 코멘트예요. 다시 연 뒤 답글을 달아 주세요";
    await tx.reviewComment.create({ data: { sectionId: c.sectionId, parentId: c.id, authorId: user.id, body: parsed.data } });
    return null;
  });
  revalidatePath("/", "layout");
  return error ? { ok: false, message: error } : { ok: true, message: "답글을 달았어요" };
}

/** 내 회사 코멘트만 잠그고 읽는다 */
async function lockComment(tx: Db, user: CurrentUser, id: string) {
  const where = { id: String(id), section: mySection(user) };
  if (!(await tx.reviewComment.count({ where }))) return null;
  await tx.$queryRaw`SELECT id FROM "ReviewComment" WHERE id = ${where.id} FOR UPDATE`;
  return tx.reviewComment.findFirst({ where, select: { id: true, sectionId: true, parentId: true, authorId: true, resolvedAt: true, suggestion: true, appliedAt: true, _count: { select: { replies: true } } } });
}

/** 해결 처리 / 다시 열기 (같은 회사면 누구나). 답글은 해결하지 않는다 */
export async function setCommentResolved(commentId: string, resolved: boolean): Promise<void> {
  const user = await requireUser();
  await prisma.reviewComment.updateMany({
    where: { id: commentId, parentId: null, section: mySection(user) },
    data: resolved ? { resolvedAt: new Date(), resolvedById: user.id } : { resolvedAt: null, resolvedById: null },
  });
  revalidatePath("/", "layout");
}

/** 지우기는 쓴 사람만. 답글이 달린 코멘트는 남의 답글까지 지워지므로 지울 수 없다 */
export async function deleteComment(commentId: string): Promise<DraftActionState> {
  const user = await requireUser();
  const error = await prisma.$transaction(async (tx) => {
    const c = await lockComment(tx, user, commentId);
    if (c?.authorId !== user.id) return c ? "쓴 사람만 지울 수 있어요" : null;
    if (c._count.replies) return "답글이 달린 코멘트는 지울 수 없어요";
    if (c.appliedAt) return "적용한 제안은 기록으로 남아서 지울 수 없어요";
    await tx.reviewComment.delete({ where: { id: c.id } });
    return null;
  });
  revalidatePath("/", "layout");
  return error ? { ok: false, message: error } : { ok: true, message: "지웠어요" };
}

/** 양식 채우기 초안: 칸 값을 한꺼번에 저장 (f:<섹션 id> = 값, 고르는 칸은 여러 번) */
export async function saveFormFields(draftId: string, _prev: DraftActionState, fd: FormData): Promise<DraftActionState> {
  const user = await requireUser();
  if (!(await prisma.draft.count({ where: { id: draftId, ...mine(user) } }))) return { ok: false, message: "초안을 찾지 못했어요" };
  const changed = await prisma.$transaction(async (tx) => {
    await lockDraft(tx, draftId); // 리뷰 결과 저장과 겹치지 않게
    const sections = await tx.draftSection.findMany({ where: { draftId }, select: { id: true, content: true, status: true, updatedAt: true, field: true, limitChars: true } });
    if (sections.some((s) => s.status === "generating" && Date.now() - s.updatedAt.getTime() < STALE_MS)) return null;
    let n = 0;
    for (const s of sections) {
      const web = isWebMeta(s.field) ? s.field : null;
      // 신청 사이트 칸은 보기가 있는 한 단계 고르기만 고르기로 저장 (연쇄 선택은 글로 "대분류 › 중분류")
      const meta = (web ? { kind: isWebChoice(web) && web.levels <= 1 && web.options.length ? "choice" : "text", options: web.options } : s.field) as { kind?: string; options?: string[] } | null;
      const raw = fd.getAll(`f:${s.id}`).map((v) => String(v));
      const content = (meta?.kind === "choice" ? raw.filter((v) => meta.options?.includes(v)).join(", ") : (raw[0] ?? "")).replace(/\r\n/g, "\n").trim().slice(0, web ? 20000 : 5000);
      // 화면을 연 뒤 고치지 않은 칸은 그대로 둔다 (그 사이 다른 사람이 저장했을 수 있음)
      const opened = fd.get(`o:${s.id}`);
      if (typeof opened === "string") {
        const before = opened.replace(/\r\n/g, "\n").trim();
        const picked = before.split(", ");
        if (content === (meta?.kind === "choice" ? (meta.options ?? []).filter((o) => picked.includes(o)).join(", ") : before)) continue;
      }
      if (content === s.content) continue;
      n++;
      await tx.draftSection.update({
        where: { id: s.id },
        data: { content, needsCheck: web ? webChecks(content, s.limitChars) : content ? [] : ["비어 있어요"], generatedBy: "human", status: "done", error: null },
      });
    }
    return n;
  });
  if (changed === null) return { ok: false, message: "AI가 칸을 채우는 중이에요. 끝나면 저장해 주세요" };
  revalidatePath("/applications/[id]/draft", "page");
  return { ok: true, message: changed ? `${changed}칸을 저장했어요` : "바뀐 칸이 없어요" };
}

/** 신청 사이트 칸: 본문의 【확인 필요】 + 글자 수 초과 + 빈 칸 */
function webChecks(content: string, limit: number | null): string[] {
  if (!content) return ["비어 있어요"];
  const n = charCount(content);
  return [...extractChecks(content), ...(limit && n > limit ? [`${n}/${limit}자 — 제한을 넘어요`] : [])];
}
