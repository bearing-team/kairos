import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { kstDateString, kstDayStart } from "@/lib/kst";
import type { ApplicationStatus } from "@/lib/status";
import { groupFiles } from "@/lib/submissionFiles";
import { allowedStepStates, finalDateChangeText, hasEvent, isEvaluation, scheduleItems, STEP_KIND_LABEL, STEP_STATE_LABEL, stepChangeText, trackingYear, yearSummaries, type StepKind, type StepState } from "@/lib/tracking";
import { checkRecordSubmission, isTracked, TRACKED } from "@/lib/transitions";
import { transition, type ResultInput, type SubmissionInput } from "@/server/applications";
import { prisma } from "@/server/db";
import { setStatus } from "@/server/matching/run";
import { notifyCanceled } from "@/server/reviews";
import type { CurrentUser } from "@/server/session";
import { normalizeTitle } from "@/server/sources/text";

// 제출 뒤의 정보(단계·일정·결과·메모)는 여기서만 바꾼다. 모두 내 회사의 제출한 지원만.
// version은 화면을 열었을 때의 Application.trackingVersion. 그 사이 바뀌었으면 아무것도 저장하지 않는다

export type TrackingResult = { ok: true; id: string } | { ok: false; message: string; errors?: Record<string, string>; existingId?: string };

export const NOT_FOUND: TrackingResult = { ok: false, message: "지원을 찾지 못했어요" };
const CONFLICT: TrackingResult = { ok: false, message: "그 사이 내용이 바뀌었어요. 새로고침한 뒤 다시 해 주세요" };
const MAX_STEPS = 20;

export class Refused extends Error {
  constructor(readonly result: TrackingResult) {
    super("refused");
  }
}
export const refuse = (message: string, errors?: Record<string, string>): never => {
  throw new Refused({ ok: false, message, errors });
};

// ── 조회 ─────────────────────────────

export const TRACKING_TABS = ["waiting", "pass", "fail", "all"] as const;
export type TrackingTab = (typeof TRACKING_TABS)[number];
const TAB_STATUSES: Record<TrackingTab, ApplicationStatus[]> = { waiting: ["submitted"], pass: ["result_pass"], fail: ["result_fail"], all: TRACKED };

const stepOrder = [{ order: "asc" }, { createdAt: "asc" }] satisfies Prisma.ApplicationStepOrderByWithRelationInput[];
/** 목록에 있는 결과 안내문 */
const liveNotice = { origin: "result_notice", uploadedAt: { not: null }, removedAt: null } satisfies Prisma.SubmissionFileWhereInput;
const listSelect = {
  id: true,
  status: true,
  submittedAt: true,
  awardText: true,
  finalResultDate: true,
  finalResultText: true,
  announcement: { select: { title: true, organization: true, executingOrg: true } },
  steps: { orderBy: stepOrder },
  files: { where: { origin: "submitted", uploadedAt: { not: null } }, select: { id: true, replacesId: true, removedAt: true } },
  _count: { select: { files: { where: liveNotice } } },
} satisfies Prisma.ApplicationSelect;

/**
 * 회사의 제출한 지원 전부. "챙길 일정"·연도별 건수는 탭·검색·연도와 상관없이 전체에서,
 * rows·counts는 연도(제출한 해, null이면 전체)·검색·탭 결과
 */
export async function listTracking(me: CurrentUser, tab: TrackingTab, q: string, now: Date, year: number | null = null) {
  const apps = await prisma.application.findMany({
    where: { companyId: me.companyId, status: { in: TRACKED } },
    orderBy: [{ submittedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    select: listSelect,
  });
  const all = apps.map((a) => ({ ...a, schedule: scheduleItems(a, now), fileCount: groupFiles(a.files).current.length, noticeCount: a._count.files }));
  const needle = q.trim().toLowerCase();
  const inYear = year === null ? all : all.filter((a) => trackingYear(a.submittedAt) === year);
  const found = needle ? inYear.filter((a) => [a.announcement.title, a.announcement.organization, a.announcement.executingOrg].some((v) => v?.toLowerCase().includes(needle))) : inYear;
  const inTab = (t: TrackingTab) => found.filter((a) => TAB_STATUSES[t].includes(a.status));
  const rows = inTab(tab);
  if (tab === "waiting") {
    // 정리할 것이 먼저, 다음 날짜순, 날짜 없는 건 뒤 (같으면 제출일 최신순 유지)
    const rank = (a: (typeof all)[number]) => (a.schedule[0]?.type === "result" ? 0 : a.schedule[0]?.type === "confirm" ? 1 : 2);
    const time = (a: (typeof all)[number]) => a.schedule[0]?.date?.getTime() ?? Number.MAX_SAFE_INTEGER;
    rows.sort((a, b) => rank(a) - rank(b) || time(a) - time(b));
  }
  return { all, rows, years: yearSummaries(all), counts: Object.fromEntries(TRACKING_TABS.map((t) => [t, inTab(t).length])) as Record<TrackingTab, number> };
}
export type TrackingRowData = Awaited<ReturnType<typeof listTracking>>["rows"][number];

/** 모든 지원의 결과 안내문, 최근에 올린 것부터 */
export function listNotices(me: CurrentUser) {
  return prisma.submissionFile.findMany({
    where: { ...liveNotice, application: { companyId: me.companyId, status: { in: TRACKED } } },
    orderBy: [{ uploadedAt: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      fileName: true,
      uploadedAt: true,
      step: { select: { label: true, state: true } },
      application: { select: { id: true, status: true, announcement: { select: { title: true, organization: true, executingOrg: true } } } },
    },
  });
}

/** 결과가 나온 지원 중 심사 피드백이나 회고를 적은 것, 최근 결과부터. 사람이 읽는 화면 전용(초안·점수에 넣지 않는다) */
export function listLessons(me: CurrentUser, q: string) {
  const text = q ? { contains: q, mode: "insensitive" as const } : undefined;
  return prisma.application.findMany({
    where: {
      companyId: me.companyId,
      status: { in: ["result_pass", "result_fail", "withdrawn"] },
      OR: [{ resultNote: { not: null } }, { lessonNote: { not: null } }],
      ...(text ? { announcement: { OR: [{ title: text }, { organization: text }, { executingOrg: text }] } } : {}),
    },
    orderBy: [{ resultAt: { sort: "desc", nulls: "last" } }, { submittedAt: { sort: "desc", nulls: "last" } }],
    take: 100,
    select: {
      id: true,
      status: true,
      submittedAt: true,
      resultAt: true,
      resultNote: true,
      lessonNote: true,
      announcement: { select: { title: true, organization: true, executingOrg: true } },
    },
  });
}

export function getTracking(me: CurrentUser, id: string) {
  return prisma.application.findFirst({
    where: { id, companyId: me.companyId, status: { in: TRACKED } },
    include: {
      announcement: { select: { id: true, title: true, organization: true, url: true, recordOnly: true } },
      steps: { orderBy: stepOrder },
      events: { orderBy: { createdAt: "desc" }, take: 50, include: { user: { select: { name: true, email: true } } } },
      trackingLogs: { orderBy: { createdAt: "desc" }, take: 100, include: { user: { select: { name: true, email: true } } } },
      files: { where: { uploadedAt: { not: null } }, orderBy: { uploadedAt: "asc" }, include: { uploadedBy: { select: { name: true, email: true } }, draft: { select: { version: true } } } },
      requiredDocs: { orderBy: [{ order: "asc" }, { createdAt: "asc" }], select: { id: true, name: true, status: true } },
      drafts: { orderBy: { version: "desc" }, select: { id: true, version: true, status: true } },
    },
  });
}
export type TrackingDetail = NonNullable<Awaited<ReturnType<typeof getTracking>>>;

/** 제출한 지원으로 기록할 공고 찾기. 마감됐거나 제외한 공고도 나온다 */
export function searchRecordable(me: CurrentUser, q: string) {
  return prisma.application.findMany({
    where: {
      companyId: me.companyId,
      status: { notIn: TRACKED },
      announcement: {
        duplicateOfId: null,
        recordOnly: false,
        OR: [{ title: { contains: q, mode: "insensitive" } }, { organization: { contains: q, mode: "insensitive" } }, { executingOrg: { contains: q, mode: "insensitive" } }],
      },
    },
    orderBy: [{ announcement: { applyEnd: { sort: "desc", nulls: "last" } } }, { createdAt: "desc" }],
    take: 20,
    select: { id: true, status: true, announcement: { select: { title: true, organization: true, applyEnd: true } } },
  });
}

export function getRecordable(me: CurrentUser, id: string) {
  return prisma.application.findFirst({
    where: { id, companyId: me.companyId, status: { notIn: TRACKED } },
    select: { id: true, announcement: { select: { title: true, organization: true } } },
  });
}

// ── 검사 ─────────────────────────────

async function isMember(me: CurrentUser, ids: string[]) {
  const unique = [...new Set(ids)];
  if (!unique.length) return true;
  return (await prisma.user.count({ where: { id: { in: unique }, companyId: me.companyId, passwordHash: { not: null } } })) === unique.length;
}

async function checkSubmission(me: CurrentUser, s: SubmissionInput): Promise<TrackingResult | null> {
  if (s.submittedAt > kstDayStart(new Date())) return { ok: false, message: "입력값을 확인해 주세요", errors: { submittedAt: "제출일은 오늘까지 넣을 수 있어요" } };
  if (s.submittedById && !(await isMember(me, [s.submittedById]))) return { ok: false, message: "입력값을 확인해 주세요", errors: { submittedById: "같은 회사 구성원만 고를 수 있어요" } };
  return null;
}

const isKnown = (e: unknown, code: string) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === code;

// ── 제출 기록 ─────────────────────────────

/** 리뷰 중(또는 초안 작성 중, 사유 필수) → 제출 완료. 승인이 끝나지 않았으면 사유가 필요하다 */
export async function submitApplication(me: CurrentUser, id: string, submission: SubmissionInput, reason: string | null): Promise<TrackingResult> {
  const bad = await checkSubmission(me, submission);
  if (bad) return bad;
  const app = await prisma.application.findFirst({ where: { id, companyId: me.companyId }, select: { status: true } });
  if (!app) return NOT_FOUND;
  // 결과가 나온 지원을 이 창으로 되돌리지 않게 제출 전 상태에서만
  if (isTracked(app.status)) return { ok: false, message: "이미 제출로 기록한 공고예요" };
  const r = await transition(id, "submitted", { userId: me.id, companyId: me.companyId, expectFrom: app.status, submission, reason });
  return r.ok ? { ok: true, id } : r;
}

const OUTSIDE = "Kairos 밖에서 제출";

/** 이미 낸 지원: 있는 공고에 기록. 점수·초안은 시작하지 않는다 (transition()을 거치지 않는 유일한 예외) */
export async function recordExisting(me: CurrentUser, id: string, submission: SubmissionInput): Promise<TrackingResult> {
  const bad = await checkSubmission(me, submission);
  if (bad) return bad;
  const app = await prisma.application.findFirst({ where: { id, companyId: me.companyId }, select: { status: true } });
  if (!app) return NOT_FOUND;
  const check = checkRecordSubmission(app.status);
  if (!check.ok) return { ok: false, message: check.error, existingId: id };
  try {
    const { canceledReviews } = await setStatus(id, app.status, "submitted", { reason: OUTSIDE, userId: me.id, data: submission });
    await notifyCanceled(canceledReviews, me.id);
  } catch (e) {
    if (isKnown(e, "P2025")) return CONFLICT;
    throw e;
  }
  return { ok: true, id };
}

/** 이미 낸 지원: Kairos에 없는 공고. 같은 주소의 공고가 있으면 거기에 기록하고, 없으면 기록용 공고(recordOnly)를 만든다 */
export async function recordNew(me: CurrentUser, input: { title: string; organization: string; url: string | null }, submission: SubmissionInput): Promise<TrackingResult> {
  const bad = await checkSubmission(me, submission);
  if (bad) return bad;

  if (input.url) {
    const found = await prisma.announcement.findFirst({
      where: { recordOnly: false, OR: [{ url: input.url }, { source: "manual", externalId: input.url }] },
      select: { id: true, duplicateOfId: true },
    });
    if (found) {
      const app = await prisma.application.findFirst({ where: { announcementId: found.duplicateOfId ?? found.id, companyId: me.companyId }, select: { id: true } });
      return app ? recordExisting(me, app.id, submission) : { ok: false, message: "이 주소의 공고가 아직 규칙 검사 전이에요. 잠시 뒤 다시 해 주세요" };
    }
  }

  // 같은 공고명·기관·제출일을 두 번 넣으면 (source, externalId)가 겹쳐서 막힌다
  const key = [me.companyId, normalizeTitle(input.title), input.organization.normalize("NFKC").replace(/\s+/g, ""), kstDateString(submission.submittedAt)].join("|");
  const hash = createHash("sha256").update(key).digest("hex").slice(0, 32);
  const externalId = `record:${hash}`;
  try {
    const id = await prisma.$transaction(async (tx) => {
      const a = await tx.announcement.create({
        // dedupeKey도 따로 둬서 나중에 모은 공고가 이 기록에 묶이지 않게 한다
        data: { ...input, source: "manual", externalId, dedupeKey: externalId, contentHash: hash, recordOnly: true, hashtags: [], raw: { recordOnly: true } },
        select: { id: true },
      });
      await tx.match.create({ data: { announcementId: a.id, companyId: me.companyId, hardFilterPassed: true, filterNotes: [], scoreStatus: "skipped" } });
      const app = await tx.application.create({
        data: { announcementId: a.id, companyId: me.companyId, status: "submitted", ownerId: submission.submittedById ?? me.id, ...submission },
        select: { id: true },
      });
      await tx.applicationEvent.create({ data: { applicationId: app.id, to: "submitted", reason: OUTSIDE, userId: me.id } });
      return app.id;
    });
    return { ok: true, id };
  } catch (e) {
    if (!isKnown(e, "P2002")) throw e;
    const app = await prisma.application.findFirst({ where: { companyId: me.companyId, announcement: { source: "manual", externalId } }, select: { id: true } });
    return { ok: false, message: "같은 공고명·기관·제출일로 기록한 지원이 이미 있어요", existingId: app?.id };
  }
}

// ── 제출한 뒤 고치기 ─────────────────────────────

const editInclude = { steps: { orderBy: stepOrder } } satisfies Prisma.ApplicationInclude;
type EditApp = Prisma.ApplicationGetPayload<{ include: typeof editInclude }>;

/**
 * 모든 수정의 공통 틀: 내 회사의 제출한 지원인지 + version 확인 → fn → 기록(fn이 준 문구).
 * version을 먼저 올려 행을 잠그므로 동시에 들어온 수정은 하나만 저장된다
 */
export async function edit(me: CurrentUser, id: string, version: number, fn: (tx: Prisma.TransactionClient, app: EditApp) => Promise<string | null>): Promise<TrackingResult> {
  try {
    return await prisma.$transaction(async (tx): Promise<TrackingResult> => {
      const n = await tx.application.updateMany({
        where: { id, companyId: me.companyId, status: { in: TRACKED }, trackingVersion: version },
        data: { trackingVersion: { increment: 1 } },
      });
      if (!n.count) return (await tx.application.count({ where: { id, companyId: me.companyId, status: { in: TRACKED } } })) ? CONFLICT : NOT_FOUND;
      const app = await tx.application.findUniqueOrThrow({ where: { id }, include: editInclude });
      const text = await fn(tx, app);
      if (text) await tx.trackingLog.create({ data: { applicationId: id, kind: "change", text, userId: me.id } });
      return { ok: true, id };
    });
  } catch (e) {
    if (e instanceof Refused) return e.result;
    throw e;
  }
}

export async function updateSubmission(me: CurrentUser, id: string, version: number, submission: SubmissionInput): Promise<TrackingResult> {
  const bad = await checkSubmission(me, submission);
  if (bad) return bad;
  return edit(me, id, version, async (tx, app) => {
    if (app.resultAt && submission.submittedAt > app.resultAt) refuse("입력값을 확인해 주세요", { submittedAt: "제출일이 결과일보다 늦어요" });
    await tx.application.update({ where: { id }, data: submission });
    const [before, after] = [app.submittedAt ? kstDateString(app.submittedAt) : "미정", kstDateString(submission.submittedAt)];
    return before === after ? "제출 정보를 고쳤어요" : `제출일 ${before} → ${after}`;
  });
}

export type StepInput = {
  kind: StepKind;
  label: string | null;
  eventDate: Date | null;
  eventTime: string | null;
  eventText: string | null;
  place: string | null;
  url: string | null;
  resultDate: Date | null;
  resultText: string | null;
  attendeeIds: string[];
  memo: string | null;
};

/** stepId가 있으면 고치고, 없으면 맨 뒤에 추가. 종류에 없는 칸은 비운다 */
export async function saveStep(me: CurrentUser, id: string, version: number, stepId: string | null, input: StepInput): Promise<TrackingResult> {
  if (input.kind === "other" && !input.label) return { ok: false, message: "입력값을 확인해 주세요", errors: { label: "무슨 일정인지 적어 주세요" } };
  const event = hasEvent(input.kind);
  const evaluation = isEvaluation(input.kind);
  const data = {
    kind: input.kind,
    label: input.label ?? STEP_KIND_LABEL[input.kind],
    eventDate: event ? input.eventDate : null,
    eventTime: event && input.eventDate ? input.eventTime : null,
    eventText: event ? input.eventText : null,
    place: event ? input.place : null,
    attendeeIds: event ? [...new Set(input.attendeeIds)] : [],
    resultDate: evaluation ? input.resultDate : null,
    resultText: evaluation ? input.resultText : null,
    url: input.url,
    memo: input.memo,
  };
  if (event && input.eventTime && !input.eventDate) return { ok: false, message: "입력값을 확인해 주세요", errors: { eventDate: "시간을 넣으려면 날짜도 넣어 주세요" } };
  if (data.eventDate && data.resultDate && data.resultDate < data.eventDate) return { ok: false, message: "입력값을 확인해 주세요", errors: { resultDate: "결과 발표일이 평가일보다 빨라요" } };
  if (!(await isMember(me, data.attendeeIds))) return { ok: false, message: "입력값을 확인해 주세요", errors: { attendeeIds: "같은 회사 구성원만 고를 수 있어요" } };

  return edit(me, id, version, async (tx, app) => {
    if (!stepId) {
      if (app.steps.length >= MAX_STEPS) refuse(`단계는 ${MAX_STEPS}개까지 넣을 수 있어요`);
      await tx.applicationStep.create({ data: { ...data, applicationId: id, order: (app.steps.at(-1)?.order ?? -1) + 1 } });
      return `단계 추가: ${data.label}`;
    }
    const before = app.steps.find((s) => s.id === stepId) ?? refuse("단계를 찾지 못했어요");
    // 종류를 바꿔서 지금 상태를 쓸 수 없으면 진행 전으로 (예: 발표평가 통과 → 협약)
    const state = allowedStepStates(data.kind).includes(before.state) ? before.state : "pending";
    await tx.applicationStep.update({ where: { id: stepId }, data: { ...data, state } });
    return stepChangeText(before, data);
  });
}

/** 처음에 자주 쓰는 단계 넣기. 이미 단계가 있으면 넣지 않는다 */
export function addPresetSteps(me: CurrentUser, id: string, version: number, kinds: StepKind[]): Promise<TrackingResult> {
  return edit(me, id, version, async (tx, app) => {
    if (app.steps.length) refuse("이미 넣은 단계가 있어요");
    await tx.applicationStep.createMany({ data: kinds.map((kind, order) => ({ applicationId: id, order, kind, label: STEP_KIND_LABEL[kind] })) });
    return `단계 추가: ${kinds.map((k) => STEP_KIND_LABEL[k]).join(", ")}`;
  });
}

export function setStepState(me: CurrentUser, id: string, version: number, stepId: string, state: StepState): Promise<TrackingResult> {
  return edit(me, id, version, async (tx, app) => {
    const step = app.steps.find((s) => s.id === stepId) ?? refuse("단계를 찾지 못했어요");
    if (!allowedStepStates(step.kind).includes(state)) refuse("이 단계에서는 쓸 수 없는 상태예요");
    if (step.state === state) return null;
    await tx.applicationStep.update({ where: { id: stepId }, data: { state } });
    return `${step.label}: ${STEP_STATE_LABEL[step.state]} → ${STEP_STATE_LABEL[state]}`;
  });
}

/** 협약은 최종 결과 뒤에 따로 보이므로, 화면에서 같은 쪽에 있는 단계끼리만 순서를 바꾼다 */
export function moveStep(me: CurrentUser, id: string, version: number, stepId: string, direction: "up" | "down"): Promise<TrackingResult> {
  return edit(me, id, version, async (tx, app) => {
    const step = app.steps.find((s) => s.id === stepId) ?? refuse("단계를 찾지 못했어요");
    const group = app.steps.filter((s) => (s.kind === "agreement") === (step.kind === "agreement"));
    const other = group[group.indexOf(step) + (direction === "up" ? -1 : 1)] ?? refuse("더 옮길 수 없어요");
    const ids = app.steps.map((s) => (s.id === step.id ? other.id : s.id === other.id ? step.id : s.id));
    for (const [order, sid] of ids.entries()) await tx.applicationStep.update({ where: { id: sid }, data: { order } });
    return null;
  });
}

export function deleteStep(me: CurrentUser, id: string, version: number, stepId: string): Promise<TrackingResult> {
  return edit(me, id, version, async (tx, app) => {
    const step = app.steps.find((s) => s.id === stepId) ?? refuse("단계를 찾지 못했어요");
    // 단계를 지우면 파일이 "처음 제출"이나 "최종 결과"의 것처럼 보이게 된다
    if (await tx.submissionFile.count({ where: { stepId, uploadedAt: { not: null }, removedAt: null } })) refuse("이 단계에 보관한 파일이 있어요. 파일을 다른 단계로 옮기거나 목록에서 뺀 뒤 지워 주세요");
    await tx.applicationStep.delete({ where: { id: stepId } });
    return `단계 삭제: ${step.label}`;
  });
}

export function saveFinalDate(me: CurrentUser, id: string, version: number, input: { finalResultDate: Date | null; finalResultText: string | null }): Promise<TrackingResult> {
  return edit(me, id, version, async (tx, app) => {
    if (app.submittedAt && input.finalResultDate && input.finalResultDate < kstDayStart(app.submittedAt)) refuse("입력값을 확인해 주세요", { finalResultDate: "제출일보다 빨라요" });
    await tx.application.update({ where: { id }, data: input });
    const same = app.finalResultDate?.getTime() === input.finalResultDate?.getTime() && app.finalResultText === input.finalResultText;
    return same ? null : finalDateChangeText(app, input);
  });
}

// ── 결과·취소 ─────────────────────────────

/** 결과 기록(제출 완료 → 선정/미선정, 상태와 내용을 한 번에). 이미 같은 결과면 내용만 고친다 */
export async function recordResult(me: CurrentUser, id: string, version: number, outcome: "result_pass" | "result_fail", result: ResultInput): Promise<TrackingResult> {
  const app = await prisma.application.findFirst({ where: { id, companyId: me.companyId }, select: { status: true, submittedAt: true } });
  if (!app || !isTracked(app.status)) return NOT_FOUND;
  const today = kstDayStart(new Date());
  if (result.resultAt > today) return { ok: false, message: "입력값을 확인해 주세요", errors: { resultAt: "결과일은 오늘까지 넣을 수 있어요" } };
  if (app.submittedAt && result.resultAt < kstDayStart(app.submittedAt)) return { ok: false, message: "입력값을 확인해 주세요", errors: { resultAt: "제출일보다 빨라요" } };
  const data = { ...result, awardText: outcome === "result_pass" ? result.awardText : null };

  if (app.status === outcome) {
    return edit(me, id, version, async (tx, current) => {
      if (current.status !== outcome) refuse("그 사이 상태가 바뀌었어요. 새로고침해 주세요");
      await tx.application.update({ where: { id }, data });
      return "결과와 회고를 고쳤어요";
    });
  }
  const r = await transition(id, outcome, { userId: me.id, companyId: me.companyId, expectFrom: "submitted", result: data, trackingVersion: version });
  return r.ok ? { ok: true, id } : r;
}

/** 취소·포기(사유 필수), 결과·취소 되돌리기, 잘못 누른 제출을 리뷰로 되돌리기 */
export async function changeTrackingStatus(me: CurrentUser, id: string, version: number, to: "withdrawn" | "submitted" | "review", reason: string | null): Promise<TrackingResult> {
  const app = await prisma.application.findFirst({ where: { id, companyId: me.companyId }, select: { status: true } });
  if (!app || !isTracked(app.status)) return NOT_FOUND;
  const r = await transition(id, to, { userId: me.id, companyId: me.companyId, expectFrom: app.status, reason, trackingVersion: version });
  return r.ok ? { ok: true, id } : r;
}

/** 메모는 쌓기만 하므로 version을 보지 않는다 */
/** 메모는 제출한 지원과 지원 중(직접 신청)에 남긴다 */
export async function addMemo(me: CurrentUser, id: string, text: string): Promise<TrackingResult> {
  const app = await prisma.application.findFirst({ where: { id, companyId: me.companyId, status: { in: [...TRACKED, "applying"] } }, select: { id: true } });
  if (!app) return NOT_FOUND;
  await prisma.trackingLog.create({ data: { applicationId: id, kind: "memo", text, userId: me.id } });
  return { ok: true, id };
}
