// 알림 메시지 만들기 (DB·네트워크 없음 → 테스트 가능). 형식은 ARCHITECTURE.md 7절
import { ddayLabel, timeline } from "@/lib/dday";
import { kstYmd } from "@/lib/kst";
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

export function digestText(items: NotifyItem[], now: Date, appBaseUrl: string | null) {
  const lines = items.map((it) =>
    [`• ${link(itemUrl(it, appBaseUrl), it.title)} — ${deadlineText(it, now)}`, it.score !== null ? `적합 ${it.score}` : null, STATUS_STYLE[it.status].label]
      .filter(Boolean)
      .join(" · "),
  );
  const head = items.length ? `*이번 주에 챙길 공고 ${items.length}개*` : "*이번 주에 챙길 공고가 없어요*";
  const tail = appBaseUrl ? `전체 보기: ${link(appBaseUrl, appBaseUrl.replace(/^https?:\/\//, ""))}` : null;
  return [head, ...lines, tail].filter(Boolean).join("\n");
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

const quote = (text: string | null) => (text?.trim() ? text.trim().split("\n").slice(0, 6).map((l) => `> ${esc(l)}`) : []);

/** 리뷰 요청 (F6.3): 리뷰어를 모두 멘션한 메시지 한 개. to는 mention() 결과 */
export function reviewRoundText(
  r: { to: string[]; from: string; title: string; url: string | null; round: number; message: string | null; dueAt: Date | null; applyStart: Date | null; applyEnd: Date | null; empty: number; checks: number },
  now: Date,
) {
  const facts = [r.dueAt ? `기한: ${md(r.dueAt)}까지` : "", `공고 ${deadlineText(r, now)}`, r.empty ? `빈 칸 ${r.empty}` : "", r.checks ? `확인 필요 ${r.checks}곳` : ""];
  return [`${r.to.join(", ")} 님, ${esc(r.from)}님이 ${link(r.url, r.title)} ${r.round}차 리뷰를 요청했어요`, ...quote(r.message), facts.filter(Boolean).join(" · ")].join("\n");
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
