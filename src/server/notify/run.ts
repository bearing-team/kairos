// 알림 발송: 다이제스트·마감 알림. 스크립트·워커·서버 액션이 같이 쓴다 (server-only 없음)
import { prisma } from "@/server/db";
import { getCompany } from "@/server/company";
import { focusWhere, openAnnouncementWhere } from "@/server/matches";
import { kstDateString, kstDayStart } from "@/lib/kst";
import { timeline } from "@/lib/dday";
import { scheduleItems } from "@/lib/tracking";
import { TRACKED } from "@/lib/transitions";
import type { Prisma } from "@/generated/prisma/client";
import {
  deadlineAlertText, deadlineBucket, digestText, inDigest, mention, requestUpdateText, reviewCanceledText, reviewResponseText, reviewRoundText, trackingAlertText, trackingBucket,
  workRequestText, type NotifyItem, type TrackingItem,
} from "./messages";
import { postSlack, slackConfigured } from "./slack";
import { requestHref } from "@/lib/requests";
import { draftCounts, type ReviewPhase } from "@/lib/review";
import { openComments, personName, reviewStates } from "@/server/reviewState";

const DAY = 86_400_000;
/** Slack 링크의 앱 주소. 배포(Amplify 웹·Fargate 워커)는 APP_BASE_URL을 꼭 넣는다. APP_PUBLIC_DOMAIN은 도메인만 줄 때 */
const appBaseUrl = () => {
  const explicit = process.env.APP_BASE_URL?.trim().replace(/\/+$/, "");
  if (explicit) return explicit;
  const domain = process.env.APP_PUBLIC_DOMAIN?.trim();
  return domain ? `https://${domain}` : null;
};

const itemSelect = {
  id: true,
  status: true,
  match: { select: { score: true } },
  announcement: { select: { id: true, title: true, url: true, applyStart: true, applyEnd: true } },
} satisfies Prisma.ApplicationSelect;

const toItem = (r: Prisma.ApplicationGetPayload<{ select: typeof itemSelect }>): NotifyItem => ({
  applicationId: r.id,
  announcementId: r.announcement.id,
  title: r.announcement.title,
  url: r.announcement.url,
  applyStart: r.announcement.applyStart,
  applyEnd: r.announcement.applyEnd,
  score: r.match.score,
  status: r.status,
});

export type SendOpts = { dryRun?: boolean; manual?: boolean; userId?: string | null; now?: Date };
export type SendResult =
  | { sent: true; text: string; itemCount: number }
  | { sent: false; text: string; itemCount: number; reason: "dry-run" | "already-sent" | "nothing" | "error"; error?: string };

// ── 주간 다이제스트 ───────────────────────────────────

export async function buildDigest(now = new Date()) {
  const company = await getCompany();
  const rows = await prisma.application.findMany({
    where: focusWhere(company.id, now),
    orderBy: [{ announcement: { applyEnd: { sort: "asc", nulls: "last" } } }, { match: { score: { sort: "desc", nulls: "last" } } }],
    take: 30,
    select: itemSelect,
  });
  const items = rows.map(toItem);
  const schedule = (await trackingSchedule(company.id, now)).filter((t) => inDigest(t.item));
  return { items, schedule, text: digestText(items, now, appBaseUrl(), schedule) };
}

/** 일정 발송은 그 주(월요일 날짜)에 한 번만. 수동은 매번 보낸다 */
export async function sendDigest(opts: SendOpts = {}): Promise<SendResult> {
  const now = opts.now ?? new Date();
  const { items, schedule, text } = await buildDigest(now);
  const itemCount = items.length + schedule.length;
  if (opts.dryRun) return { sent: false, reason: "dry-run", text, itemCount };

  const kstWeekday = new Date(now.getTime() + 9 * 3600e3).getUTCDay(); // 0=일
  const monday = new Date(kstDayStart(now).getTime() - ((kstWeekday + 6) % 7) * DAY);
  const key = opts.manual ? null : `digest:${kstDateString(monday)}`;
  if (key && (await prisma.notification.findUnique({ where: { dedupeKey: key } }))) {
    return { sent: false, reason: "already-sent", text, itemCount };
  }
  return deliver("digest", text, itemCount, key, opts);
}

// ── 마감 알림 ─────────────────────────────────────────

const ALERT_STATUSES = ["drafting", "review"] as const; // 진행 중 (PRD F6.2)

export async function buildDeadlineAlerts(now = new Date()) {
  const company = await getCompany();
  const rows = await prisma.application.findMany({
    where: {
      companyId: company.id,
      status: { in: [...ALERT_STATUSES] },
      announcement: { ...openAnnouncementWhere(now), applyEnd: { not: null, lt: new Date(kstDayStart(now).getTime() + 8 * DAY) } },
    },
    orderBy: { announcement: { applyEnd: "asc" } },
    select: { ...itemSelect, deadlineAlerts: { select: { bucket: true } } },
  });
  const due: { item: NotifyItem; bucket: number }[] = [];
  for (const r of rows) {
    const t = timeline(r.announcement.applyStart, r.announcement.applyEnd, now);
    if (t.phase !== "open" || t.daysLeft === null) continue;
    const bucket = deadlineBucket(t.daysLeft);
    if (bucket === null || r.deadlineAlerts.some((a) => a.bucket === bucket)) continue; // 그 구간은 이미 알림
    due.push({ item: toItem(r), bucket });
  }
  return { due, text: due.length ? deadlineAlertText(due.map((d) => d.item), now, appBaseUrl()) : "" };
}

export async function sendDeadlineAlerts(opts: SendOpts = {}): Promise<SendResult> {
  const now = opts.now ?? new Date();
  const { due, text } = await buildDeadlineAlerts(now);
  if (!due.length) return { sent: false, reason: "nothing", text, itemCount: 0 };
  if (opts.dryRun) return { sent: false, reason: "dry-run", text, itemCount: due.length };
  return deliver("deadline", text, due.length, null, opts, {
    alerts: { create: due.map((d) => ({ applicationId: d.item.applicationId, bucket: d.bucket })) },
  });
}

// ── 지원 일정 ─────────────────────────────────────────

const byDate = (a: TrackingItem, b: TrackingItem) =>
  (a.item.date?.getTime() ?? 0) - (b.item.date?.getTime() ?? 0) || (a.item.time ?? "").localeCompare(b.item.time ?? "");

/** 제출한 지원의 남은 일정, 날짜순. 지원 현황과 같은 계산(scheduleItems)이고, 직접 넣은 지난 지원(recordOnly)도 들어간다 */
async function trackingSchedule(companyId: string, now: Date) {
  const apps = await prisma.application.findMany({
    where: { companyId, status: { in: TRACKED } },
    select: {
      id: true,
      status: true,
      ownerId: true,
      finalResultDate: true,
      finalResultText: true,
      announcement: { select: { title: true } },
      steps: { orderBy: [{ order: "asc" }, { createdAt: "asc" }] },
      trackingAlerts: { select: { itemKey: true, date: true, bucket: true } },
    },
  });
  return apps
    .flatMap((a) => scheduleItems(a, now).map((item) => ({ applicationId: a.id, title: a.announcement.title, ownerId: a.ownerId, sent: a.trackingAlerts, item })))
    .sort(byDate);
}

export async function buildTrackingAlerts(now = new Date()) {
  const company = await getCompany();
  const due = (await trackingSchedule(company.id, now)).flatMap((t) => {
    const bucket = trackingBucket(t.item);
    if (bucket === null || !t.item.date) return [];
    const date = kstDateString(t.item.date);
    if (t.sent.some((s) => s.itemKey === t.item.key && s.date === date && s.bucket === bucket)) return []; // 이 날짜의 이 구간은 이미 알림
    return [{ ...t, bucket, date }];
  });
  if (!due.length) return { due, text: "", mentions: {} };

  const users = await prisma.user.findMany({ where: { companyId: company.id }, select: { id: true, name: true, email: true, slackUserId: true } });
  const find = (ids: string[]) => ids.flatMap((id) => users.find((u) => u.id === id) ?? []);
  const alerts = due.map((d) => {
    const attendees = find(d.item.attendeeIds);
    return { ...d, people: (attendees.length ? attendees : find(d.ownerId ? [d.ownerId] : [])).map(mention) };
  });
  // 화면 미리보기에서 <@U…> 대신 보여 줄 이름
  const mentions = Object.fromEntries(users.flatMap((u) => (u.slackUserId ? [[u.slackUserId, u.name ?? u.email ?? "구성원"]] : []))) as Record<string, string>;
  return { due, text: trackingAlertText(alerts, appBaseUrl()), mentions };
}

export async function sendTrackingAlerts(opts: SendOpts = {}): Promise<SendResult> {
  const { due, text } = await buildTrackingAlerts(opts.now ?? new Date());
  if (!due.length) return { sent: false, reason: "nothing", text, itemCount: 0 };
  if (opts.dryRun) return { sent: false, reason: "dry-run", text, itemCount: due.length };
  return deliver("tracking", text, due.length, null, opts, {
    trackingAlerts: { createMany: { data: due.map((d) => ({ applicationId: d.applicationId, itemKey: d.item.key, date: d.date, bucket: d.bucket })), skipDuplicates: true } },
  });
}

// ── 공통 ─────────────────────────────────────────────

async function deliver(
  kind: "digest" | "deadline" | "review" | "request" | "tracking",
  text: string,
  itemCount: number,
  dedupeKey: string | null,
  opts: SendOpts,
  onSent: Pick<Prisma.NotificationUncheckedCreateInput, "alerts" | "trackingAlerts"> = {},
): Promise<SendResult> {
  const r = await postSlack(text);
  // 성공했을 때만 중복 방지 키·알린 구간을 기록 → 실패하면 다음 실행에서 다시 보낸다
  await prisma.notification.create({
    data: {
      kind, text, itemCount, ok: r.ok, error: r.ok ? null : r.error, manual: !!opts.manual, userId: opts.userId ?? null,
      dedupeKey: r.ok ? dedupeKey : null,
      ...(r.ok ? onSent : {}),
    },
  });
  return r.ok ? { sent: true, text, itemCount } : { sent: false, reason: "error", error: r.error, text, itemCount };
}

export async function recentNotifications(take = 10) {
  return prisma.notification.findMany({ orderBy: { createdAt: "desc" }, take, select: { id: true, kind: true, itemCount: true, ok: true, error: true, manual: true, createdAt: true } });
}

export function describeSend(r: SendResult) {
  if (r.sent) return `보냈어요 (${r.itemCount}건)`;
  return { "dry-run": `미리보기 (${r.itemCount}건)`, "already-sent": "이번 주에는 이미 보냈어요", nothing: "보낼 알림이 없어요", error: `실패: ${r.error}` }[r.reason];
}

const mentionSelect = { select: { id: true, name: true, email: true, slackUserId: true } } as const;
const draftUrl = (applicationId: string) => {
  const base = appBaseUrl();
  return base ? `${base}${requestHref(applicationId, null)}` : null;
};

/** 리뷰 요청 알림 (F6.3). 그 사이 취소했거나 답한 사람은 뺀다. Slack이 없으면 보내지 않고, 실패는 기록만 */
export async function sendReviewRound(roundId: string, toIds: string[], now = new Date()): Promise<SendResult | null> {
  if (!slackConfigured()) return null;
  const r = await prisma.reviewRound.findUnique({
    where: { id: roundId },
    select: {
      number: true,
      message: true,
      dueAt: true,
      applicationId: true,
      requests: { where: { toId: { in: toIds }, status: "open" }, orderBy: { createdAt: "asc" }, select: { from: mentionSelect, to: mentionSelect } },
      draft: { select: { sections: { select: { content: true, needsCheck: true } } } },
      application: { select: { announcement: { select: { title: true, applyStart: true, applyEnd: true } } } },
    },
  });
  if (!r?.requests.length) return null;
  const { title, applyStart, applyEnd } = r.application.announcement;
  const { empty, checks } = draftCounts(r.draft.sections);
  const from = r.requests[0].from;
  const text = reviewRoundText(
    { to: r.requests.map((x) => mention(x.to)), from: personName(from), title, url: draftUrl(r.applicationId), round: r.number, message: r.message, dueAt: r.dueAt, applyStart, applyEnd, empty, checks },
    now,
  );
  return deliver("review", text, r.requests.length, null, { manual: true, userId: from.id });
}

const NEXT_STEP: Partial<Record<ReviewPhase, string>> = {
  fixing: "모두 답했어요. 고친 뒤 다시 리뷰를 요청해 주세요",
  ready: "모두 답했어요. 이제 제출할 수 있어요",
  stalled: "리뷰어를 다시 정해 주세요",
};

/** 리뷰 결과·거절 알림: 담당자와 요청한 사람에게. 결과는 그때의 기록(event)으로 써서, 뒤에 바꿔도 섞이지 않는다 */
export async function sendReviewResponse(eventId: string): Promise<SendResult | null> {
  if (!slackConfigured()) return null;
  const e = await prisma.workRequestEvent.findUnique({
    where: { id: eventId },
    select: {
      action: true,
      note: true,
      userId: true,
      request: {
        select: {
          applicationId: true,
          fromId: true,
          to: mentionSelect,
          round: { select: { number: true, requestedById: true } },
          application: { select: { ownerId: true, announcement: { select: { title: true } } } },
        },
      },
    },
  });
  if (!e?.request.round || (e.action !== "approved" && e.action !== "changes" && e.action !== "declined")) return null;
  const { applicationId, application, round, to, fromId } = e.request;
  const ids = [application.ownerId, round.requestedById ?? fromId].filter((id): id is string => !!id && id !== e.userId);
  const [people, states, comments] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: ids } }, ...mentionSelect }),
    reviewStates([applicationId]),
    openComments([applicationId]),
  ]);
  // 다음 차수가 시작됐으면 남은 리뷰어·다음 할 일은 이 결과와 상관없다
  const state = states.get(applicationId);
  const current = state?.number === round.number ? state : null;
  const text = reviewResponseText({
    to: people.map(mention),
    reviewer: personName(to),
    action: e.action,
    title: application.announcement.title,
    url: draftUrl(applicationId),
    round: round.number,
    note: e.note,
    comments: comments.get(applicationId)?.current ?? 0,
    pending: current?.pending.map(personName) ?? [],
    next: (current && NEXT_STEP[current.phase]) ?? null,
  });
  return deliver("review", text, 1, null, { manual: true, userId: e.userId });
}

/** 리뷰 취소 알림: 받은 사람들에게 한 번. 취소한 본인과 그 사이 다시 요청받은 사람은 뺀다 */
export async function sendReviewCanceled(requestIds: string[], byId: string | null): Promise<SendResult | null> {
  if (!slackConfigured()) return null;
  const rows = await prisma.workRequest.findMany({
    where: { id: { in: requestIds }, status: "canceled", ...(byId ? { toId: { not: byId } } : {}) },
    select: {
      applicationId: true,
      to: mentionSelect,
      application: { select: { announcement: { select: { title: true } } } },
      events: { where: { action: "canceled" }, orderBy: { createdAt: "desc" }, take: 1, select: { note: true } },
    },
  });
  if (!rows.length) return null;
  const { applicationId, application, events } = rows[0];
  const again = await prisma.workRequest.findMany({ where: { applicationId, roundId: { not: null }, status: "open" }, select: { toId: true } });
  const to = rows.filter((r) => !again.some((x) => x.toId === r.to.id)).map((r) => mention(r.to));
  if (!to.length) return null;
  const text = reviewCanceledText({ to, title: application.announcement.title, url: draftUrl(applicationId), note: events[0]?.note ?? null });
  return deliver("review", text, to.length, null, { manual: true, userId: byId });
}

/** 구성원 요청 알림. Slack이 없거나 이미 끝난 요청이면 보내지 않는다. 실패는 기록만 */
export async function sendWorkRequest(requestId: string): Promise<SendResult | null> {
  if (!slackConfigured()) return null;
  const r = await prisma.workRequest.findUnique({
    where: { id: requestId },
    select: {
      kind: true,
      status: true,
      applicationId: true,
      sectionTitle: true,
      section: { select: { order: true, draft: { select: { version: true } } } },
      message: true,
      dueAt: true,
      fromId: true,
      from: { select: { name: true, email: true } },
      to: { select: { name: true, email: true, slackUserId: true } },
      application: { select: { announcement: { select: { title: true } } } },
    },
  });
  if (!r || r.status !== "open") return null;
  const base = appBaseUrl();
  const text = workRequestText({
    kind: r.kind,
    to: mention(r.to),
    from: r.from.name ?? r.from.email ?? "구성원",
    title: r.application.announcement.title,
    url: base ? `${base}${requestHref(r.applicationId, r.section)}` : null,
    sectionTitle: r.sectionTitle,
    message: r.message,
    dueAt: r.dueAt,
  });
  return deliver("request", text, 1, null, { manual: true, userId: r.fromId });
}

/** 도움 요청 완료·거절·취소·다시 열기 알림: 한 사람의 상대방에게. 그때의 기록(event)으로 써서, 그 사이 다시 바뀌어도 섞이지 않는다 */
export async function sendRequestUpdate(eventId: string): Promise<SendResult | null> {
  if (!slackConfigured()) return null;
  const e = await prisma.workRequestEvent.findUnique({
    where: { id: eventId },
    select: {
      action: true,
      note: true,
      userId: true,
      request: {
        select: {
          kind: true,
          roundId: true,
          applicationId: true,
          sectionTitle: true,
          section: { select: { order: true, draft: { select: { version: true } } } },
          from: mentionSelect,
          to: mentionSelect,
          application: { select: { announcement: { select: { title: true } } } },
        },
      },
    },
  });
  if (!e || e.request.roundId || (e.action !== "done" && e.action !== "declined" && e.action !== "canceled" && e.action !== "reopened")) return null;
  const { from, to, ...r } = e.request;
  const [by, target] = e.userId === from.id ? [from, to] : [to, from];
  if (e.userId !== by.id) return null; // 누가 했는지 모르면(탈퇴 등) 지어내지 않는다
  const base = appBaseUrl();
  const text = requestUpdateText({
    to: mention(target),
    by: personName(by),
    kind: r.kind,
    action: e.action,
    title: r.application.announcement.title,
    url: base ? `${base}${requestHref(r.applicationId, r.section)}` : null,
    sectionTitle: r.sectionTitle,
    note: e.note,
  });
  return deliver("request", text, 1, null, { manual: true, userId: by.id });
}
