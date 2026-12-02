// 구성원 요청 표기와 규칙 (화면·Slack·서버 공통, 순수)
import { kstDateString, kstDayStart, kstYmd } from "./kst";
import { STATUS_STYLE, type ApplicationStatus } from "./status";
import { daysUntil } from "./tracking";

export type RequestKind = "write" | "supplement" | "review" | "other";
export type RequestStatus = "open" | "done" | "declined" | "canceled";

/** 도움 요청으로 보낼 수 있는 종류. 리뷰는 "리뷰 요청하기" 창으로만 (src/server/reviews.ts) */
export type HelpKind = Exclude<RequestKind, "review">;
export const HELP_KINDS: HelpKind[] = ["write", "supplement", "other"];

/** 칩·선택지에 쓰는 이름과 Slack 문장용 목적어(조사 포함) */
export const REQUEST_KIND: Record<RequestKind, { label: string; verb: string; hint: string }> = {
  write: {
    label: "작성 요청",
    verb: "작성을",
    hint: "비어 있는 섹션이나 새 내용을 써 달라고",
  },
  supplement: {
    label: "보강 요청",
    verb: "보강을",
    hint: "이미 쓴 내용에 숫자·근거·사례를 더해 달라고",
  },
  review: {
    label: "리뷰 요청",
    verb: "리뷰를",
    hint: "읽어 보고 승인하거나 수정을 요청해 달라고",
  },
  other: {
    label: "기타 요청",
    verb: "확인을",
    hint: "서류 준비 등 그 밖의 일",
  },
};

export const REQUEST_STATUS: Record<RequestStatus, { label: string; tone: "open" | "done" | "muted" }> = {
  open: { label: "진행 중", tone: "open" },
  done: { label: "완료", tone: "done" },
  declined: { label: "거절", tone: "muted" },
  canceled: { label: "취소", tone: "muted" },
};

export const isHelpKind = (v: unknown): v is HelpKind => typeof v === "string" && (HELP_KINDS as string[]).includes(v);

// ── 규칙 ─────────────────────────────

export type RequestAction = "done" | "declined" | "canceled" | "reopen";

/** 받은 사람: 완료·거절 / 보낸 사람: 취소 / 끝난 요청은 둘 다 다시 열기. 막는 이유를 돌려준다 (되면 null) */
export function requestActionError(action: RequestAction, o: { status: RequestStatus; isFrom: boolean; isTo: boolean; note: string | null }): string | null {
  if (action === "reopen") {
    if (!o.isFrom && !o.isTo) return "보낸 사람이나 받은 사람만 다시 열 수 있어요";
    if (o.status === "open") return "이미 진행 중인 요청이에요";
    return o.note ? null : "다시 여는 이유를 한 줄 남겨 주세요";
  }
  if (action === "canceled" ? !o.isFrom : !o.isTo) return action === "canceled" ? "보낸 사람만 취소할 수 있어요" : "받은 사람만 완료·거절할 수 있어요";
  if (o.status !== "open") return "이미 끝난 요청이에요";
  return action === "declined" && !o.note ? "거절 사유를 한 줄 남겨 주세요" : null;
}

/** 요청 기록(WorkRequestEvent) 한 줄에 쓰는 이름 */
export const REQUEST_EVENT = {
  sent: "보냄",
  done: "완료",
  declined: "거절",
  canceled: "취소",
  reopened: "다시 엶",
  approved: "승인",
  changes: "수정 요청",
} as const;
export type RequestEventAction = keyof typeof REQUEST_EVENT;

/** 기한 입력(YYYY-MM-DD) → KST 그날 23:59:59. 비우면 null */
export function parseDue(due: string | null, now: Date): { ok: true; at: Date | null } | { ok: false; message: string } {
  if (!due) return { ok: true, at: null };
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(due);
  const at = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + 1) - 9 * 3600e3 - 1000) : null;
  if (!at || Number.isNaN(at.getTime()) || kstDateString(at) !== due) return { ok: false, message: "기한 형식이 올바르지 않아요" };
  if (at < kstDayStart(now)) return { ok: false, message: "기한이 이미 지났어요" };
  return { ok: true, at };
}

/** 기한이 지났거나 가까운 순서. 기한이 없으면 뒤로 */
export const byDue = (a: { dueAt: Date | null }, b: { dueAt: Date | null }) => (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity) || 0;

/** 내 차례 위 요약: 기한이 지난 일과 오늘까지인 일 수 (KST) */
export function dueSummary(items: { dueAt: Date | null }[], now: Date) {
  let overdue = 0;
  let today = 0;
  for (const { dueAt } of items) {
    if (!dueAt) continue;
    const left = daysUntil(dueAt, now);
    if (left < 0) overdue++;
    else if (left === 0) today++;
  }
  return { overdue, today };
}

/** 지원이 초안 작성 중·리뷰 중이 아니면 카드에 한 줄로 알린다 (요청은 자동으로 닫지 않는다) */
export function appStatusNote(status: ApplicationStatus): string | null {
  if (status === "drafting" || status === "review") return null;
  if (status === "submitted" || status === "result_pass" || status === "result_fail") return "이미 제출한 지원이에요. 필요 없으면 완료나 거절로 닫아 주세요";
  const label = STATUS_STYLE[status].label;
  const code = label.charCodeAt(label.length - 1) - 0xac00;
  return `지금 지원 상태는 ‘${label}’${code >= 0 && code <= 11171 && code % 28 === 0 ? "예요" : "이에요"}`;
}

/** 다시 열면서 기한을 바꿨을 때 기록에 덧붙이는 말 */
export function dueChangeNote(at: Date): string {
  const { month, day } = kstYmd(at);
  return `기한을 ${month}월 ${day}일로 정했어요`;
}

/** 기한 알림을 보내는 날: 하루 전 · 당일 · 하루 지남 (KST). 그 밖의 날은 null */
export function dueReminder(dueAt: Date, now: Date): string | null {
  return { 1: "내일까지", 0: "오늘까지", [-1]: "하루 지남" }[daysUntil(dueAt, now)] ?? null;
}

/** 요청이 가리키는 초안 위치 (섹션이 이전 버전이면 그 버전으로) */
export function requestHref(applicationId: string, section: { order: number; draft: { version: number } } | null) {
  if (!section) return `/applications/${applicationId}/draft`;
  return `/applications/${applicationId}/draft?v=${section.draft.version}#sec-${section.order}`;
}
