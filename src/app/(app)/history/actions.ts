"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { MAX_NOTICE, type NoticeCandidate } from "@/lib/noticeSchedule";
import { STEP_KINDS, STEP_STATES } from "@/lib/tracking";
import { requireUser } from "@/server/session";
import { parseKstDate } from "@/server/sources/dates";
import { normalizeUrl } from "@/server/sources/fetchPage";
import { finishUpload, keepDraftCopy, moveFile, setFileRemoved, startUpload, UPLOAD_ORIGINS, type UploadOrigin, type UploadTarget } from "@/server/tracking/files";
import { extractSchedule } from "@/server/tracking/notice";
import { addPrepItem, removePrepItem, restorePrepItem, saveApplyInfo, setPrepAssignee, setPrepReady, startApplying, startApplyingNew } from "@/server/tracking/applying";
import {
  addMemo,
  addPresetSteps,
  changeTrackingStatus,
  deleteStep,
  getTracking,
  moveStep,
  recordExisting,
  recordNew,
  recordResult,
  saveFinalDate,
  saveStep,
  setStepState,
  submitApplication,
  updateSubmission,
  type TrackingResult,
} from "@/server/tracking/store";

export type TrackingState = { ok: boolean; message?: string; errors?: Record<string, string>; existingId?: string };

// ── 입력 검사 ─────────────────────────────

const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `${max}자까지 쓸 수 있어요`)
    .transform((v) => v || null);

const date = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (!v) return null;
    const d = /^\d{4}-\d{2}-\d{2}$/.test(v) ? parseKstDate(v) : null;
    if (d) return d;
    ctx.addIssue({ code: "custom", message: "날짜 형식이 맞지 않아요" });
    return z.NEVER;
  });

const requiredDate = date.transform((v, ctx) => {
  if (v) return v;
  ctx.addIssue({ code: "custom", message: "날짜를 넣어 주세요" });
  return z.NEVER;
});

// 화면에서 링크로 열리므로 http(s)만
const link = z
  .string()
  .trim()
  .max(2000, "주소가 너무 길어요")
  .transform((v, ctx) => {
    if (!v) return null;
    try {
      return normalizeUrl(v);
    } catch {
      ctx.addIssue({ code: "custom", message: "https://로 시작하는 주소를 넣어 주세요" });
      return z.NEVER;
    }
  });

const SubmissionSchema = z.object({
  submittedAt: requiredDate,
  submittedById: opt(100),
  submitMethod: opt(200),
  receiptNo: opt(200),
  agencyContact: opt(500),
});

const RecordSchema = z.object({
  title: z.string().trim().min(1, "공고명을 입력해 주세요").max(300, "300자까지 쓸 수 있어요"),
  organization: z.string().trim().min(1, "기관을 입력해 주세요").max(300, "300자까지 쓸 수 있어요"),
  url: link,
});

const StepSchema = z.object({
  kind: z.enum(STEP_KINDS),
  label: opt(100),
  eventDate: date,
  eventTime: z
    .string()
    .trim()
    .regex(/^(([01]\d|2[0-3]):[0-5]\d)?$/, "시간 형식이 맞지 않아요")
    .transform((v) => v || null),
  eventText: opt(200),
  place: opt(300),
  url: link,
  resultDate: date,
  resultText: opt(200),
  memo: opt(2000),
});

const FinalSchema = z.object({ finalResultDate: date, finalResultText: opt(200) });

const ResultSchema = z.object({
  outcome: z.enum(["result_pass", "result_fail"], { message: "결과를 골라 주세요" }),
  resultAt: requiredDate,
  awardText: opt(1000),
  resultNote: opt(5000),
  lessonNote: opt(5000),
});

function parse<S extends z.ZodObject>(schema: S, fd: FormData): { ok: true; data: z.output<S> } | { ok: false; state: TrackingState } {
  const r = schema.safeParse(Object.fromEntries(Object.keys(schema.shape).map((k) => [k, String(fd.get(k) ?? "").replace(/\r\n/g, "\n")])));
  if (r.success) return { ok: true, data: r.data };
  const errors: Record<string, string> = {};
  for (const i of r.error.issues) errors[String(i.path[0])] ??= i.message;
  return { ok: false, state: { ok: false, message: "입력값을 확인해 주세요", errors } };
}

const BAD: TrackingState = { ok: false, message: "요청이 올바르지 않아요. 새로고침해 주세요" };
const Ref = z.object({ id: z.string().min(1).max(100), version: z.number().int() });
const StepId = z.string().min(1).max(100);

/** 성공이면 화면을 새로 읽고, 실패면 이유를 그대로 돌려준다 */
function finish(r: TrackingResult): TrackingState {
  if (!r.ok) return r;
  revalidatePath("/", "layout");
  return { ok: true };
}

// ── 제출 기록 ─────────────────────────────

/** 리뷰 중 → 제출 완료. 성공하면 지원 현황 상세로 */
export async function submitDone(applicationId: string, fd: FormData): Promise<TrackingState> {
  const me = await requireUser();
  const p = parse(SubmissionSchema, fd);
  if (!p.ok) return p.state;
  const reason = String(fd.get("reason") ?? "").trim().slice(0, 300) || null;
  const r = await submitApplication(me, String(applicationId), p.data, reason);
  if (!r.ok) return r;
  revalidatePath("/", "layout");
  redirect(`/history/${r.id}`);
}

/** 이미 낸 지원. applicationId가 있으면 그 공고에, 없으면 입력한 공고명으로 */
export async function recordPast(applicationId: string | null, fd: FormData): Promise<TrackingState> {
  const me = await requireUser();
  const s = parse(SubmissionSchema, fd);
  const a = applicationId ? null : parse(RecordSchema, fd);
  if (!s.ok || (a && !a.ok)) {
    const errors = { ...(s.ok ? {} : s.state.errors), ...(a && !a.ok ? a.state.errors : {}) };
    return { ok: false, message: "입력값을 확인해 주세요", errors };
  }
  const r = a ? await recordNew(me, a.data, s.data) : await recordExisting(me, String(applicationId), s.data);
  if (!r.ok) return r;
  revalidatePath("/", "layout");
  redirect(`/history/${r.id}`);
}

// ── 상세 화면에서 바꾸기 ─────────────────────────────

export type TrackingRef = z.infer<typeof Ref>;

export async function saveSubmission(target: TrackingRef, fd: FormData): Promise<TrackingState> {
  const me = await requireUser();
  const t = Ref.safeParse(target);
  if (!t.success) return BAD;
  const p = parse(SubmissionSchema, fd);
  return p.ok ? finish(await updateSubmission(me, t.data.id, t.data.version, p.data)) : p.state;
}

export async function saveTrackingStep(target: TrackingRef, stepId: string | null, fd: FormData): Promise<TrackingState> {
  const me = await requireUser();
  const t = Ref.safeParse(target);
  const sid = StepId.nullable().safeParse(stepId);
  const attendeeIds = z.array(z.string().max(100)).max(50).safeParse(fd.getAll("attendeeIds"));
  if (!t.success || !sid.success || !attendeeIds.success) return BAD;
  const p = parse(StepSchema, fd);
  return p.ok ? finish(await saveStep(me, t.data.id, t.data.version, sid.data, { ...p.data, attendeeIds: attendeeIds.data })) : p.state;
}

export type NoticeState = { ok: true; key: string; candidates: NoticeCandidate[] } | { ok: false; message: string } | null;

/** 기관 안내문에서 일정 후보 찾기. 아무것도 저장하지 않는다 */
export async function findNoticeSchedule(applicationId: string, _prev: NoticeState, fd: FormData): Promise<NoticeState> {
  const me = await requireUser();
  const notice = String(fd.get("notice") ?? "").replace(/\r\n/g, "\n").trim();
  if (!notice) return { ok: false, message: "안내문을 붙여 넣어 주세요" };
  if (notice.length > MAX_NOTICE) return { ok: false, message: `안내문은 ${MAX_NOTICE.toLocaleString("ko-KR")}자까지 읽을 수 있어요` };
  const app = await getTracking(me, String(applicationId));
  if (!app) return { ok: false, message: "지원을 찾지 못했어요" };
  if (app.status !== "submitted" && app.status !== "result_pass") return { ok: false, message: "결과를 기다리거나 선정된 지원에서만 쓸 수 있어요" };
  const r = await extractSchedule(app, notice);
  return r.ok ? { ...r, key: crypto.randomUUID() } : r;
}

export async function addPreset(target: TrackingRef, withPresentation: boolean): Promise<TrackingState> {
  const me = await requireUser();
  const t = Ref.safeParse(target);
  if (!t.success) return BAD;
  return finish(await addPresetSteps(me, t.data.id, t.data.version, withPresentation === true ? ["document", "presentation"] : ["document"]));
}

export async function changeStepState(target: TrackingRef, stepId: string, state: string): Promise<TrackingState> {
  const me = await requireUser();
  const t = Ref.safeParse(target);
  const sid = StepId.safeParse(stepId);
  const st = z.enum(STEP_STATES).safeParse(state);
  if (!t.success || !sid.success || !st.success) return BAD;
  return finish(await setStepState(me, t.data.id, t.data.version, sid.data, st.data));
}

export async function reorderStep(target: TrackingRef, stepId: string, direction: "up" | "down"): Promise<TrackingState> {
  const me = await requireUser();
  const t = Ref.safeParse(target);
  const sid = StepId.safeParse(stepId);
  if (!t.success || !sid.success || (direction !== "up" && direction !== "down")) return BAD;
  return finish(await moveStep(me, t.data.id, t.data.version, sid.data, direction));
}

export async function removeStep(target: TrackingRef, stepId: string): Promise<TrackingState> {
  const me = await requireUser();
  const t = Ref.safeParse(target);
  const sid = StepId.safeParse(stepId);
  if (!t.success || !sid.success) return BAD;
  return finish(await deleteStep(me, t.data.id, t.data.version, sid.data));
}

export async function saveFinalResultDate(target: TrackingRef, fd: FormData): Promise<TrackingState> {
  const me = await requireUser();
  const t = Ref.safeParse(target);
  if (!t.success) return BAD;
  const p = parse(FinalSchema, fd);
  return p.ok ? finish(await saveFinalDate(me, t.data.id, t.data.version, p.data)) : p.state;
}

export async function saveResult(target: TrackingRef, fd: FormData): Promise<TrackingState> {
  const me = await requireUser();
  const t = Ref.safeParse(target);
  if (!t.success) return BAD;
  const p = parse(ResultSchema, fd);
  if (!p.ok) return p.state;
  const { outcome, ...result } = p.data;
  return finish(await recordResult(me, t.data.id, t.data.version, outcome, result));
}

export async function changeTracking(target: TrackingRef, to: "withdrawn" | "submitted" | "review", fd: FormData): Promise<TrackingState> {
  const me = await requireUser();
  const t = Ref.safeParse(target);
  const status = z.enum(["withdrawn", "submitted", "review"]).safeParse(to);
  if (!t.success || !status.success) return BAD;
  const reason = String(fd.get("reason") ?? "").trim().slice(0, 500) || null;
  if (status.data === "withdrawn" && !reason) return { ok: false, message: "입력값을 확인해 주세요", errors: { reason: "취소·포기한 이유를 적어 주세요" } };
  const r = await changeTrackingStatus(me, t.data.id, t.data.version, status.data, reason);
  if (r.ok && status.data === "review") {
    // 리뷰로 되돌리면 지원 현황에서 빠진다
    revalidatePath("/", "layout");
    redirect("/board");
  }
  return finish(r);
}

export async function saveMemo(applicationId: string, fd: FormData): Promise<TrackingState> {
  const me = await requireUser();
  const text = String(fd.get("memo") ?? "").replace(/\r\n/g, "\n").trim();
  if (!text) return { ok: false, message: "메모를 적어 주세요" };
  if (text.length > 2000) return { ok: false, message: "메모는 2000자까지 쓸 수 있어요" };
  return finish(await addMemo(me, String(applicationId), text));
}

// ── 제출 파일 ─────────────────────────────

const Id = z.string().min(1).max(100);
const FileSchema = z.object({ fileName: z.string().min(1).max(255), size: z.number().int().nonnegative(), sha256: z.string().regex(/^[a-f0-9]{64}$/) });
const PlaceSchema = z.object({ stepId: opt(100), requiredDocId: opt(100) });

/** 올릴 곳 만들기. 파일 내용은 브라우저가 돌려받은 주소로 직접 보낸다 */
export async function beginFileUpload(applicationId: string, origin: UploadOrigin, file: z.infer<typeof FileSchema>): Promise<UploadTarget> {
  const me = await requireUser();
  const id = Id.safeParse(applicationId);
  const o = z.enum(UPLOAD_ORIGINS).safeParse(origin);
  const f = FileSchema.safeParse(file);
  if (!id.success || !o.success || !f.success) return { ok: false, message: "파일 정보를 읽지 못했어요. 파일 이름이 너무 길면 줄여 주세요" };
  return startUpload(me, id.data, o.data, f.data);
}

export async function completeFileUpload(fileId: string, place: { stepId: string; requiredDocId: string }, replacesId: string | null): Promise<TrackingState> {
  const me = await requireUser();
  const id = Id.safeParse(fileId);
  const p = PlaceSchema.safeParse(place);
  const old = Id.nullable().safeParse(replacesId);
  if (!id.success || !p.success || !old.success) return BAD;
  return finish(await finishUpload(me, id.data, p.data, old.data));
}

export async function saveFilePlace(target: TrackingRef, fileId: string, fd: FormData): Promise<TrackingState> {
  const me = await requireUser();
  const t = Ref.safeParse(target);
  const id = Id.safeParse(fileId);
  if (!t.success || !id.success) return BAD;
  const p = parse(PlaceSchema, fd);
  return p.ok ? finish(await moveFile(me, t.data.id, t.data.version, id.data, p.data)) : p.state;
}

export async function changeFileRemoved(target: TrackingRef, fileId: string, removed: boolean): Promise<TrackingState> {
  const me = await requireUser();
  const t = Ref.safeParse(target);
  const id = Id.safeParse(fileId);
  if (!t.success || !id.success || typeof removed !== "boolean") return BAD;
  return finish(await setFileRemoved(me, t.data.id, t.data.version, id.data, removed));
}

export async function saveDraftCopy(applicationId: string, fd: FormData): Promise<TrackingState> {
  const me = await requireUser();
  const id = Id.safeParse(applicationId);
  const draftId = Id.safeParse(fd.get("draftId"));
  if (!id.success || !draftId.success) return BAD;
  return finish(await keepDraftCopy(me, id.data, draftId.data));
}

// ── 지원 중 (직접 신청) ─────────────────────────────

const ApplyingNewSchema = z.object({
  title: z.string().trim().min(1, "공고명을 입력해 주세요").max(300, "300자까지 쓸 수 있어요"),
  organization: z.string().trim().min(1, "기관을 입력해 주세요").max(300, "300자까지 쓸 수 있어요"),
  url: link,
  applyEnd: date,
  submitMethod: opt(200),
});

/** 지원 중으로 시작. applicationId가 있으면 그 공고를, 없으면 입력한 공고로. 성공하면 지원 중 상세로 */
export async function beginApplying(applicationId: string | null, fd: FormData): Promise<TrackingState> {
  const me = await requireUser();
  let r: TrackingResult;
  if (applicationId) {
    const m = parse(z.object({ submitMethod: opt(200) }), fd);
    if (!m.ok) return m.state;
    r = await startApplying(me, String(applicationId), m.data.submitMethod);
  } else {
    const p = parse(ApplyingNewSchema, fd);
    if (!p.ok) return p.state;
    r = await startApplyingNew(me, p.data);
  }
  if (!r.ok) return r;
  revalidatePath("/", "layout");
  redirect(`/history/${r.id}`);
}

const PrepName = z.string().trim().min(1, "항목 이름을 적어 주세요").max(200, "200자까지 쓸 수 있어요");

export async function addPrep(applicationId: string, fd: FormData): Promise<TrackingState> {
  const me = await requireUser();
  const name = PrepName.safeParse(String(fd.get("name") ?? ""));
  if (!name.success) return { ok: false, message: name.error.issues[0].message };
  return finish(await addPrepItem(me, String(applicationId), name.data));
}

export async function markPrep(docId: string, ready: boolean): Promise<TrackingState> {
  const me = await requireUser();
  const id = Id.safeParse(docId);
  if (!id.success || typeof ready !== "boolean") return BAD;
  return finish(await setPrepReady(me, id.data, ready));
}

export async function assignPrep(docId: string, assigneeId: string): Promise<TrackingState> {
  const me = await requireUser();
  const id = Id.safeParse(docId);
  const who = z.string().max(100).safeParse(assigneeId);
  if (!id.success || !who.success) return BAD;
  return finish(await setPrepAssignee(me, id.data, who.data || null));
}

export async function dropPrep(docId: string, restore = false): Promise<TrackingState> {
  const me = await requireUser();
  const id = Id.safeParse(docId);
  if (!id.success) return BAD;
  return finish(restore ? await restorePrepItem(me, id.data) : await removePrepItem(me, id.data));
}

const ApplyInfoSchema = z.object({ submitMethod: opt(200), agencyContact: opt(500), ownerId: opt(100) });
const OwnAnnouncementSchema = z.object({ applyEnd: date, url: link });

/** 신청 정보. own이면(직접 넣은 공고) 마감일·신청 주소도 */
export async function saveApplying(applicationId: string, own: boolean, fd: FormData): Promise<TrackingState> {
  const me = await requireUser();
  const p = parse(ApplyInfoSchema, fd);
  const o = own ? parse(OwnAnnouncementSchema, fd) : null;
  if (!p.ok || (o && !o.ok)) return { ok: false, message: "입력값을 확인해 주세요", errors: { ...(p.ok ? {} : p.state.errors), ...(o && !o.ok ? o.state.errors : {}) } };
  return finish(await saveApplyInfo(me, String(applicationId), { ...p.data, ...(o?.ok ? o.data : {}) }));
}
