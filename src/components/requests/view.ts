// 요청 줄 → 화면용 값 (서버 컴포넌트에서 만들어 클라이언트에 넘긴다)
import { formatKstRelative } from "@/lib/format";
import { kstDateString, kstYmd } from "@/lib/kst";
import { daysUntil } from "@/lib/tracking";
import { appStatusNote, REQUEST_EVENT, REQUEST_STATUS, requestHref, type RequestKind, type RequestStatus } from "@/lib/requests";
import type { ReviewVerdict } from "@/lib/review";
import type { RequestRow } from "@/server/requests";

export type RequestView = {
  id: string;
  kind: RequestKind;
  status: RequestStatus;
  message: string;
  reply: string | null;
  title: string;
  href: string;
  sectionTitle: string | null;
  /** 리뷰 요청창으로 보낸 리뷰면 몇 차인지. 예전 리뷰 요청은 null */
  round: number | null;
  verdict: ReviewVerdict | null;
  from: { id: string; name: string | null; email: string | null };
  to: { id: string; name: string | null; email: string | null };
  created: string;
  /** 끝난 요청이면 누가 언제 어떻게 끝냈는지 (기록이 없던 예전 요청은 받은·보낸 사람으로 짐작하지 않고 상태만) */
  closed: { label: string; by: string | null; when: string | null } | null;
  /** 지원이 초안 작성 중·리뷰 중이 아니면 알리는 한 줄 */
  appNote: string | null;
  due: { label: string; urgent: boolean; overdue: boolean } | null;
  /** 다시 열기 폼: 지금 기한(끝난 요청도) 표기와 고를 수 있는 첫날 (KST) */
  dueText: string | null;
  today: string;
  role: "to" | "from" | "other";
  /** 다시 열어서 진행 중이면, 다시 연 사람과 이유 */
  reopened: { by: string; note: string | null; when: string } | null;
  /** 보낸 뒤 일어난 일 (오래된 순). 다시 열면 지워지는 이전 답도 여기 남는다 */
  history: { id: string; label: string; by: string; when: string; note: string | null }[];
};

const WEEK = ["일", "월", "화", "수", "목", "금", "토"];

export function dueLabel(dueAt: Date, now: Date) {
  const { month, day, year } = kstYmd(dueAt);
  const w = WEEK[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  const left = daysUntil(dueAt, now);
  const rel = left < 0 ? `${-left}일 지남` : left === 0 ? "오늘까지" : left === 1 ? "내일까지" : `D-${left}`;
  return {
    label: `${month}.${String(day).padStart(2, "0")}(${w}) · ${rel}`,
    urgent: left <= 1,
    overdue: left < 0,
  };
}

export function toRequestView(r: RequestRow, meId: string, now: Date): RequestView {
  const history = r.events
    .filter((e) => e.action !== "sent")
    .map((e) => ({ id: e.id, label: REQUEST_EVENT[e.action], by: e.user ? (e.user.name ?? e.user.email ?? "구성원") : "자동", when: formatKstRelative(e.createdAt, now), note: e.note }));
  const last = history.at(-1);
  const closedBy = r.status === "open" ? undefined : r.events.findLast((e) => e.action === r.status);
  return {
    id: r.id,
    kind: r.kind,
    status: r.status,
    message: r.message,
    reply: r.reply,
    title: r.application.announcement.title,
    href: requestHref(r.applicationId, r.section),
    sectionTitle: r.sectionTitle,
    round: r.round?.number ?? null,
    verdict: r.verdict,
    from: r.from,
    to: r.to,
    created: formatKstRelative(r.createdAt, now),
    closed:
      r.status === "open"
        ? null
        : {
            label: r.verdict ? REQUEST_STATUS.done.label : REQUEST_STATUS[r.status].label,
            by: closedBy?.user ? (closedBy.user.name ?? closedBy.user.email ?? "구성원") : null,
            when: closedBy ? formatKstRelative(closedBy.createdAt, now) : r.respondedAt ? formatKstRelative(r.respondedAt, now) : null,
          },
    appNote: r.status === "open" ? appStatusNote(r.application.status) : null,
    due: r.dueAt && r.status === "open" ? dueLabel(r.dueAt, now) : null,
    dueText: r.dueAt ? dueLabel(r.dueAt, now).label : null,
    today: kstDateString(now),
    role: r.to.id === meId ? "to" : r.from.id === meId ? "from" : "other",
    reopened: r.status === "open" && !r.round && last && r.events.at(-1)?.action === "reopened" ? { by: last.by, note: last.note, when: last.when } : null,
    history,
  };
}
