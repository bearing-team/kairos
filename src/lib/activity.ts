// 지원 하나의 진행 기록 (전자결재의 결재 이력). 이미 남는 기록(상태 변경·초안·리뷰 차수·요청 기록·적용한 제안)을 한 줄씩으로 (순수)
import { withRo } from "./format";
import { REQUEST_KIND, type RequestEventAction, type RequestKind } from "./requests";
import { STATUS_STYLE, type ApplicationStatus } from "./status";

export type ActivityTone = "status" | "draft" | "review" | "request";
export type ActivityItem = { id: string; at: Date; who: string | null; text: string; note: string | null; tone: ActivityTone };

/** 사람이 없는 기록(자동)은 who = null */
export function statusText(from: ApplicationStatus | null, to: ApplicationStatus): string {
  return from ? `${STATUS_STYLE[from].label} → ${withRo(STATUS_STYLE[to].label)} 바꿈` : `${STATUS_STYLE[to].label} 상태로 시작`;
}

export function draftText(version: number): string {
  return `초안 v${version} 만듦`;
}

export function roundText(number: number, reviewers: string[]): string {
  const who = reviewers.length > 2 ? `${reviewers.slice(0, 2).join(", ")} 외 ${reviewers.length - 2}명` : reviewers.join(", ");
  return `${number}차 리뷰 요청${who ? ` · 리뷰어 ${who}` : ""}`;
}

/**
 * 요청 기록 한 줄. 리뷰는 round(차수)가 있다.
 * 리뷰의 처음 "보냄"은 차수 줄과 겹쳐서 부르는 쪽에서 뺀다. handoff = 넘겨받은 사람의 보냄 (넘긴 사람의 취소 줄은 뺀다)
 */
export function requestEventText(e: { action: RequestEventAction; kind: RequestKind; round: number | null; to: string; section: string | null; auto: boolean; handoff?: boolean }): string {
  const where = e.section ? ` ‘${e.section}’` : "";
  if (e.round !== null) {
    const r = `${e.round}차 리뷰`;
    if (e.handoff) return `${r}를 ${e.to}님에게 넘김`;
    switch (e.action) {
      case "approved":
        return `${r} 승인`;
      case "changes":
        return `${r} 수정 요청`;
      case "declined":
        return `${r} 거절`;
      case "canceled":
        return e.auto ? `${e.to}님의 ${r} 자동 취소` : `${e.to}님의 ${r} 취소`;
      case "sent":
      case "reopened":
        return `${e.to}님에게 ${r} 요청`;
      case "done":
        return `${r} 완료`;
    }
  }
  const kind = REQUEST_KIND[e.kind].label;
  switch (e.action) {
    case "sent":
      return `${e.to}님에게${where} ${kind}`;
    case "done":
      return `${e.to}님이${where} ${kind} 완료`;
    case "declined":
      return `${e.to}님이${where} ${kind} 거절`;
    case "canceled":
      return `${e.to}님에게 보낸${where} ${kind} 취소`;
    case "reopened":
      return `${e.to}님의${where} ${kind} 다시 엶`;
    default:
      return `${kind} 기록`;
  }
}

/** 넘긴 사람의 취소 기록 (reviews.ts delegateReview가 남기는 문구) */
export const handoffCancelNote = (to: string, note: string | null) => `${to}님에게 넘김${note ? ` · ${note}` : ""}`;
export const isHandoffCancel = (action: RequestEventAction, note: string | null) => action === "canceled" && !!note && /^.+님에게 넘김( · |$)/.test(note);

export function suggestionText(section: string): string {
  return `‘${section}’ 수정 제안 적용`;
}

/** 최근 것부터, 같은 시각이면 id 순으로 고정 */
export function sortActivity(items: ActivityItem[]): ActivityItem[] {
  return [...items].sort((a, b) => b.at.getTime() - a.at.getTime() || (a.id < b.id ? 1 : -1));
}
