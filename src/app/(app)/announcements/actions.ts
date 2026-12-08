"use server";

import { revalidatePath } from "next/cache";
import { refreshMatches } from "@/server/matching/run";
import { runInBackground } from "@/server/jobs/background";
import { llmConfigured } from "@/server/llm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/server/session";
import { extractFromUrl, type ExtractResult } from "@/server/sources/manual";
import { normalizeUrl } from "@/server/sources/fetchPage";
import { parseKstDate } from "@/server/sources/dates";
import { upsertAnnouncements } from "@/server/sources/upsert";
import { prisma } from "@/server/db";
import { retryFailedScores } from "@/server/announcements";
import { moveNewsletterAnnouncement } from "@/server/events/fromNewsletter";

// ── URL로 추가 ─────────────────────────────

export type ExtractState = { ok: true; result: ExtractResult } | { ok: false; message: string; existingId?: string } | null;

export async function extractUrl(_prev: ExtractState, fd: FormData): Promise<ExtractState> {
  await requireUser();
  const raw = String(fd.get("url") ?? "");
  let url: string;
  try {
    url = normalizeUrl(raw);
  } catch {
    return { ok: false, message: "올바른 주소를 넣어 주세요 (https://로 시작)" };
  }
  const existing = await prisma.announcement.findFirst({ where: { OR: [{ url }, { source: "manual", externalId: url }] }, select: { id: true, title: true, duplicateOfId: true } });
  if (existing) return { ok: false, message: `이미 있는 공고예요: ${existing.title}`, existingId: existing.duplicateOfId ?? existing.id };
  try {
    return { ok: true, result: await extractFromUrl(url) };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "페이지를 가져오지 못했어요" };
  }
}

const opt = z
  .string()
  .trim()
  .transform((v) => (v ? v : null));
const date = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (!v) return null;
    const d = parseKstDate(v);
    if (!d) {
      ctx.addIssue({ code: "custom", message: "날짜 형식이 맞지 않아요" });
      return z.NEVER;
    }
    return d;
  });

const manualSchema = z.object({
  url: z.string().trim().min(1),
  title: z.string().trim().min(1, "공고명을 입력해 주세요"),
  organization: opt,
  executingOrg: opt,
  summary: opt,
  target: opt,
  regionLimit: opt,
  applyStart: date,
  applyEnd: date,
  applyPeriodText: opt,
  supportAmountText: opt,
  category: opt,
  applyUrl: opt,
});

export type SaveState = { ok: false; message: string; errors?: Record<string, string> } | null;

export async function saveManualAnnouncement(_prev: SaveState, fd: FormData): Promise<SaveState> {
  await requireUser();
  const parsed = manualSchema.safeParse(Object.fromEntries(Object.keys(manualSchema.shape).map((k) => [k, String(fd.get(k) ?? "")])));
  if (!parsed.success) {
    return { ok: false, message: "입력값을 확인해 주세요", errors: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])) };
  }
  const d = parsed.data;
  if (d.applyStart && d.applyEnd && d.applyStart > d.applyEnd) {
    return { ok: false, message: "입력값을 확인해 주세요", errors: { applyEnd: "마감일이 시작일보다 빨라요" } };
  }
  let url: string;
  try {
    url = normalizeUrl(d.url);
  } catch {
    return { ok: false, message: "주소가 올바르지 않아요" };
  }
  const attachments = fd
    .getAll("attachment")
    .map(String)
    .map((v) => {
      const [href, ...name] = v.split("\t");
      return { url: href, fileName: name.join("\t") || "첨부파일", kind: "other" as const };
    })
    .filter((a) => /^https?:\/\//.test(a.url));

  const saved = await upsertAnnouncements([
    {
      source: "manual",
      externalId: url,
      url,
      title: d.title,
      organization: d.organization,
      executingOrg: d.executingOrg,
      summary: d.summary,
      target: d.target,
      regionLimit: d.regionLimit,
      applyStart: d.applyStart,
      applyEnd: d.applyEnd,
      applyPeriodText: d.applyPeriodText,
      supportAmountText: d.supportAmountText,
      category: d.category,
      hashtags: [],
      applyUrl: d.applyUrl,
      attachments,
      raw: { addedFrom: url },
    },
  ]);
  const newId = saved.createdIds[0];
  if (newId) {
    await refreshMatches({ announcementIds: [newId] });
    if (llmConfigured()) await runInBackground({ kind: "score-pending" });
  }
  revalidatePath("/", "layout");
  redirect(newId ? `/announcements/${newId}` : "/announcements?source=manual");
}

// ── 점수 실패 다시 매기기 ─────────────────────────────

export type RetryState = { ok: boolean; message: string } | null;

export async function retryScores(_prev: RetryState): Promise<RetryState> {
  const user = await requireUser();
  if (!llmConfigured()) return { ok: false, message: "ANTHROPIC_API_KEY가 없어 점수를 매길 수 없어요" };
  const n = await retryFailedScores(user.companyId);
  if (n) await runInBackground({ kind: "score-pending" });
  revalidatePath("/announcements");
  return { ok: true, message: n ? `${n}건을 다시 매기고 있어요. 잠시 뒤 새로 고쳐 주세요` : "다시 매길 공고가 없어요" };
}

export type MoveState = { ok: boolean; message: string } | null;

/** 뉴스레터의 행사 줄(공고) → 행사 (M6 3단계). 만들었거나 이미 있으면 그 행사로 간다 */
export async function moveToEvent(announcementId: string, _prev: MoveState): Promise<MoveState> {
  const me = await requireUser();
  const r = await moveNewsletterAnnouncement({ companyId: me.companyId, id: me.id }, announcementId);
  if (!r.ok) return { ok: false, message: r.message };
  if (llmConfigured()) await runInBackground({ kind: "event-score" });
  revalidatePath("/events");
  redirect(`/events/${r.id}`);
}
