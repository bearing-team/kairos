// 리뷰 → 화면용 값 (서버 컴포넌트에서 만들어 클라이언트에 넘긴다)
import { formatKstRelative } from "@/lib/format";
import { VERDICT_LABEL, type ReviewPhase } from "@/lib/review";
import { REQUEST_STATUS } from "@/lib/requests";
import type { ApplicationStatus } from "@/lib/status";
import type { Round } from "@/server/reviewState";
import type { ReviewerRow } from "./ReviewPanel";

export function reviewerRows(round: Round, now: Date): ReviewerRow[] {
  return round.requests.map((r) => ({
    requestId: r.id,
    person: r.to,
    state: r.status === "done" ? (r.verdict ?? "done") : r.status,
    label: r.status === "open" ? "기다리는 중" : r.verdict && r.status === "done" ? VERDICT_LABEL[r.verdict] : REQUEST_STATUS[r.status].label,
    when: r.respondedAt ? formatKstRelative(r.respondedAt, now) : null,
    note: r.reply,
  }));
}

const REVIEW_HINT: Record<ReviewPhase, string> = {
  unassigned: "리뷰 요청하기에서 리뷰어를 골라 주세요.",
  outdated: "새 초안을 확인하고 다시 리뷰를 요청해 주세요.",
  waiting: "모두 답하면 담당자에게 알려요.",
  fixing: "고친 뒤 다시 리뷰를 요청해 주세요.",
  ready: "제출한 뒤 제출 완료로 표시해 주세요.",
  stalled: "리뷰어를 더하거나 다시 리뷰를 요청해 주세요.",
};

/** "지금" 패널의 설명 한 줄. 할 일만 알려 주고 버튼은 오른쪽 위에 하나만 둔다 */
export function nowHint(o: { status: ApplicationStatus; phase: ReviewPhase; reviewing: boolean; openComments: number }): string {
  if (o.status === "excluded") return "관심 없음으로 뺀 공고예요.";
  if (o.status === "review") {
    if (o.reviewing) return "내용을 확인하고 아래에서 승인하거나 수정을 요청해 주세요.";
    const comments = o.phase === "fixing" && o.openComments ? `열린 코멘트 ${o.openComments}개를 확인해 주세요. ` : "";
    return comments + REVIEW_HINT[o.phase];
  }
  if (["new", "triage", "interested", "drafting"].includes(o.status)) return "다 쓰면 리뷰를 요청해 주세요.";
  return "제출한 지원이에요. 결과는 지원 현황에서 확인해요.";
}
