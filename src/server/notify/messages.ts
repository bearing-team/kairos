// 알림 메시지 만들기 (DB·네트워크 없음 → 테스트 가능). 형식은 ARCHITECTURE.md 7절
import { ddayLabel, timeline } from "@/lib/dday";
import { kstYmd } from "@/lib/kst";
import { isOurEvent, scheduleText, trackDday, type ScheduleItem } from "@/lib/tracking";
import { STATUS_STYLE, type ApplicationStatus } from "@/lib/status";
import { esc, link } from "./slack";
import { REQUEST_KIND, type RequestKind } from "@/lib/requests";

export type NotifyItem = {
  applicationId: string;
  announcementId: string;
  title: string;
  url: string | null; // 원문 공고
  applyStart: Date | null;
  applyEnd: Date | null;
  score: number | null;
  status: ApplicationStatus;
};

const md = (d: Date) => {
  const { month, day } = kstYmd(d);
  return `${String(month).padStart(2, "0")}.${String(day).padStart(2, "0")}`;
};

/** 원문이 없으면 앱 상세로 */
const itemUrl = (it: NotifyItem, appBaseUrl: string | null) => it.url ?? (appBaseUrl ? `${appBaseUrl}/announcements/${it.announcementId}` : null);

/** "12.08 마감 (D-15)" / "12.19 마감 · 12.01 접수 시작" / "상시" */
export function deadlineText(it: Pick<NotifyItem, "applyStart" | "applyEnd">, now: Date) {
  const t = timeline(it.applyStart, it.applyEnd, now);
  if (!it.applyEnd) return t.phase === "upcoming" && it.applyStart ? `${md(it.applyStart)} 접수 시작` : "상시 접수";
  if (t.phase === "open") return `${md(it.applyEnd)} 마감 (${ddayLabel(t)})`;
  if (t.phase === "upcoming" && it.applyStart) return `${md(it.applyEnd)} 마감 · ${md(it.applyStart)} 접수 시작`;
  return `${md(it.applyEnd)} 마감`;
}

/** 제출한 지원의 일정 하나 */
export type TrackingItem = { applicationId: string; title: string; item: ScheduleItem };

const historyUrl = (applicationId: string, appBaseUrl: string | null) => (appBaseUrl ? `${appBaseUrl}/history/${applicationId}` : null);
/** "12.08 14:00 · D-7 · 부산센터" */
const scheduleWhen = (i: ScheduleItem, bold = false) => {
  const dday = i.daysLeft === null ? null : trackDday(i.daysLeft);
  return [[i.date ? md(i.date) : null, i.time].filter(Boolean).join(" "), dday && bold ? `*${dday}*` : dday, i.place ? esc(i.place) : null].filter(Boolean).join(" · ");
};

/** 공고가 0건이어도 지원 일정·행사는 보여 준다. events = digestEventLines() 결과 */
export function digestText(items: NotifyItem[], now: Date, appBaseUrl: string | null, schedule: TrackingItem[] = [], events: string[] = []) {
  const lines = items.map((it) =>
    [`• ${link(itemUrl(it, appBaseUrl), it.title)} — ${deadlineText(it, now)}`, it.score !== null ? `적합 ${it.score}` : null, STATUS_STYLE[it.status].label]
      .filter(Boolean)
      .join(" · "),
  );
  const head = items.length ? `*이번 주에 챙길 공고 ${items.length}개*` : "*이번 주에 챙길 공고가 없어요*";
  const tail = appBaseUrl ? `전체 보기: ${link(appBaseUrl, appBaseUrl.replace(/^https?:\/\//, ""))}` : null;
  const tracking = schedule.length
    ? [`*이번 주 지원 일정 ${schedule.length}건*`, ...schedule.map((t) => `• ${link(historyUrl(t.applicationId, appBaseUrl), t.title)} ${esc(t.item.label)} — ${scheduleWhen(t.item)}`)]
    : [];
  return [head, ...lines, ...tracking, ...events, tail].filter(Boolean).join("\n");
}

// ── 마감 알림 ─────────────────────────────────────────

export const DEADLINE_BUCKETS = [7, 3, 1] as const;

/** 남은 날이 들어가는 가장 좁은 구간 (D-5 → 7, D-2 → 3, D-0 → 1). 7일보다 멀면 null */
export function deadlineBucket(daysLeft: number): number | null {
  if (daysLeft < 0) return null;
  const fits = DEADLINE_BUCKETS.filter((b) => daysLeft <= b);
  return fits.length ? Math.min(...fits) : null;
}

export function deadlineAlertText(items: NotifyItem[], now: Date, appBaseUrl: string | null) {
  const lines = items.map((it) => {
    const t = timeline(it.applyStart, it.applyEnd, now);
    return `• ${link(itemUrl(it, appBaseUrl), it.title)} — *${ddayLabel(t)}* · ${STATUS_STYLE[it.status].label}${
      appBaseUrl ? ` · ${link(`${appBaseUrl}/announcements/${it.announcementId}`, "열기")}` : ""
    }`;
  });
  return [`*마감이 다가오는 공고 ${items.length}개*`, ...lines].join("\n");
}

// ── 지원 일정 알림 ─────────────────────────────────────

/** 다이제스트 "이번 주 지원 일정": 공고와 같이 오늘부터 D-7까지, 날짜가 있는 것만 */
export const inDigest = (i: ScheduleItem) => i.type === "date" && i.daysLeft !== null && i.daysLeft <= 7;

/** 결과 발표 당일 = 0, 3일 지나도 결과가 없음 = -3 */
export const RESULT_DAY = 0;
export const RESULT_LATE = -3;

/**
 * 오늘 알릴 구간. 알릴 게 아니면 null
 * - 참석·할 일: 남은 날짜의 7/3/1 구간 (마감 알림과 같다)
 * - 결과 발표: 당일(못 보냈으면 2일 뒤까지), 3일 지나면 결과를 적어 달라고 한 번 더
 * 날짜 없이 문구만 있거나, 날짜가 지난 우리 일정은 알리지 않는다
 */
export function trackingBucket(i: ScheduleItem): number | null {
  if (!i.date || i.daysLeft === null) return null;
  if (isOurEvent(i)) return i.type === "date" ? deadlineBucket(i.daysLeft) : null;
  if (i.type !== "date" && i.type !== "result") return null;
  if (i.daysLeft > 0) return null;
  return i.daysLeft > RESULT_LATE ? RESULT_DAY : RESULT_LATE;
}

/** people: mention() 결과 (참석자, 없으면 담당자) */
export function trackingAlertText(alerts: (TrackingItem & { people: string[] })[], appBaseUrl: string | null) {
  const lines = alerts.map(({ applicationId, title, item, people }) => {
    const name = link(historyUrl(applicationId, appBaseUrl), title);
    const what = item.type === "result" ? `${name} — ${esc(scheduleText(item))}` : `${name} ${esc(item.label)} — ${scheduleWhen(item, true)}`;
    return `• ${[what, people.join(" ")].filter(Boolean).join(" · ")}`;
  });
  return [`*챙길 지원 일정 ${alerts.length}건*`, ...lines].join("\n");
}

// ── 리뷰 ───────────────────────────────────────────

const quote = (text: string | null) => (text?.trim() ? text.trim().split("\n").slice(0, 6).map((l) => `> ${esc(l)}`) : []);

/** 리뷰 요청 (F6.3): 리뷰어를 모두 멘션한 메시지 한 개. to는 mention() 결과 */
export function reviewRoundText(
  r: { to: string[]; from: string; title: string; url: string | null; round: number; message: string | null; dueAt: Date | null; applyStart: Date | null; applyEnd: Date | null; empty: number; checks: number; handoff?: boolean },
  now: Date,
) {
  const facts = [r.dueAt ? `기한: ${md(r.dueAt)}까지` : "", `공고 ${deadlineText(r, now)}`, r.empty ? `빈 칸 ${r.empty}` : "", r.checks ? `확인 필요 ${r.checks}곳` : ""];
  // handoff = 다른 리뷰어가 넘긴 리뷰 (message는 넘기며 남긴 말)
  const verb = r.handoff ? "리뷰를 넘겼어요" : "리뷰를 요청했어요";
  return [`${r.to.join(", ")} 님, ${esc(r.from)}님이 ${link(r.url, r.title)} ${r.round}차 ${verb}`, ...quote(r.message), facts.filter(Boolean).join(" · ")].join("\n");
}

const RESPONSE = { approved: "승인했어요", changes: "수정을 요청했어요", declined: "리뷰하기 어렵다고 했어요" };

/** 리뷰 결과·거절. next는 모두 답했을 때의 다음 할 일 */
export function reviewResponseText(r: {
  to: string[];
  reviewer: string;
  action: keyof typeof RESPONSE;
  title: string;
  url: string | null;
  round: number;
  note: string | null;
  comments: number;
  pending: string[];
  next: string | null;
}) {
  const who = r.to.length ? `${r.to.join(", ")} 님, ` : "";
  const tail = [
    r.action !== "declined" && r.comments ? `열린 코멘트 ${r.comments}개` : "",
    r.pending.length ? `아직 답하지 않은 리뷰어: ${r.pending.map(esc).join(", ")}` : (r.next ?? ""),
  ].filter(Boolean);
  return [`${who}${esc(r.reviewer)}님이 ${link(r.url, r.title)} ${r.round}차 리뷰에서 ${RESPONSE[r.action]}`, ...quote(r.note), ...(tail.length ? [tail.join(" · ")] : [])].join("\n");
}

/** 답하지 않은 리뷰 취소. 한 번에 여러 명이면 묶어서 */
export function reviewCanceledText(r: { to: string[]; title: string; url: string | null; note: string | null }) {
  return `${r.to.join(", ")} 님, ${link(r.url, r.title)} 리뷰는 이제 안 하셔도 돼요${r.note ? ` (${esc(r.note)})` : ""}`;
}

/** Slack 멘션: 멤버 ID(U…/W…)가 있으면 <@ID>, 없으면 이름 */
export function mention(u: { name: string | null; email: string | null; slackUserId: string | null }) {
  if (u.slackUserId && /^[UW][A-Z0-9]{2,}$/.test(u.slackUserId)) return `<@${u.slackUserId}>`;
  return `*${esc(u.name ?? u.email ?? "구성원")}*`;
}

const UPDATE = { done: "완료했어요", declined: "거절했어요", canceled: "취소했어요", reopened: "다시 열었어요" };

/** 도움 요청 완료·거절·취소·다시 열기: 상대방 한 명에게. to는 mention() 결과 */
export function requestUpdateText(r: { to: string; by: string; kind: RequestKind; action: keyof typeof UPDATE; title: string; url: string | null; sectionTitle: string | null; note: string | null }) {
  const what = `${link(r.url, r.title)}${r.sectionTitle ? ` ‘${esc(r.sectionTitle)}’` : ""}`;
  return [`${r.to} 님, ${esc(r.by)}님이 ${what} ${REQUEST_KIND[r.kind].label}을 ${UPDATE[r.action]}`, ...quote(r.note)].join("\n");
}

export type DueItem = { title: string; url: string | null; kind: RequestKind; round: number | null; sectionTitle: string | null; when: string };

/** 기한 알림: 한 사람에게 모아서. to는 mention() 결과, when은 dueReminder() */
export function dueReminderText(to: string, items: DueItem[]) {
  const lines = items.map((i) => {
    const what = i.round ? `${i.round}차 리뷰` : `${i.sectionTitle ? `‘${esc(i.sectionTitle)}’ ` : ""}${REQUEST_KIND[i.kind].label}`;
    return `• ${link(i.url, i.title)} ${what} — *${i.when}*`;
  });
  return [`${to} 님, 기한을 확인할 요청이 ${items.length}건 있어요`, ...lines].join("\n");
}

/** 구성원 요청: "@받는사람 님, 보낸사람님이 <링크|공고명> ‘섹션’ 보강을 요청했어요" + 메시지·기한 */
export function workRequestText(r: {
  kind: RequestKind;
  to: string; // mention() 결과
  from: string;
  title: string;
  url: string | null;
  sectionTitle: string | null;
  message: string;
  dueAt: Date | null;
}) {
  const what = `${link(r.url, r.title)}${r.sectionTitle ? ` ‘${esc(r.sectionTitle)}’` : ""}`;
  const lines = [`${r.to} 님, ${esc(r.from)}님이 ${what} ${REQUEST_KIND[r.kind].verb} 요청했어요`];
  const msg = r.message.trim();
  if (msg) lines.push(...msg.split("\n").slice(0, 6).map((l) => `> ${esc(l)}`));
  if (r.dueAt) lines.push(`기한: ${md(r.dueAt)}까지`);
  return lines.join("\n");
}
