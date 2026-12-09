// 초안 화면 위 단계 표시 (순수). 초안 작성 → 차수별 리뷰 → 제출 준비 → 제출. 상태를 새로 저장하지 않고 지원 상태·차수로만 계산한다
import { hasVerdict, isPending, reviewPhase, type RoundLike } from "./review";
import type { ApplicationStatus } from "./status";
import { isTracked } from "./transitions";

export type StepState = "done" | "current" | "todo";
export type Step = { key: string; label: string; sub: string; state: StepState };

type RoundIn = RoundLike & { number: number };

/** 차수 하나가 어떻게 끝났는지 (마지막 차수가 아니면 이걸로만 보여 준다) */
export function roundOutcome(r: RoundLike): string {
  if (r.requests.some(isPending)) return "답하지 않은 리뷰어가 있어요";
  if (r.requests.some((q) => hasVerdict(q, "changes"))) return "수정 요청으로 끝남";
  if (r.requests.some((q) => hasVerdict(q, "approved"))) return "승인으로 끝남";
  return "답 없이 끝남";
}

export function reviewSteps(o: {
  status: ApplicationStatus;
  rounds: RoundIn[];
  latestDraftId: string | null;
  /** 지금 내가 답할 리뷰가 있는지 */
  myTurn: boolean;
  docs: { ready: number; total: number };
}): Step[] {
  const tracked = isTracked(o.status);
  const last = o.rounds.at(-1) ?? null;
  const phase = reviewPhase(last, o.latestDraftId);
  const inReview = o.status === "review";
  const ready = tracked || (inReview && phase === "ready");

  const steps: Step[] = [
    {
      key: "draft",
      label: "초안 작성",
      sub: o.rounds.length || inReview || tracked ? "완료" : "쓰는 중",
      state: o.rounds.length || inReview || tracked ? "done" : "current",
    },
  ];

  if (!o.rounds.length) {
    if (tracked) steps.push({ key: "review", label: "리뷰", sub: "리뷰 없이 제출", state: "done" });
    else if (inReview) steps.push({ key: "review", label: "리뷰", sub: "리뷰어를 정해 주세요", state: "current" });
    else steps.push({ key: "review", label: "리뷰", sub: "요청 전", state: "todo" });
  }
  for (const r of o.rounds) {
    const isLast = r === last;
    const answered = r.requests.filter((q) => q.status === "done").length;
    const total = r.requests.filter((q) => q.status !== "canceled").length;
    let state: StepState = "done";
    let sub = roundOutcome(r);
    if (isLast && inReview) {
      if (phase === "waiting") {
        state = "current";
        sub = o.myTurn ? "지금 · 내 차례" : `리뷰 중 · ${answered}/${total} 답함`;
      } else if (phase === "fixing") {
        state = "current";
        sub = "수정 요청 · 고치는 중";
      } else if (phase === "outdated") {
        sub = "새 초안이라 다시 리뷰 필요";
      } else if (phase === "stalled") {
        state = "current";
        sub = "리뷰어를 다시 정해 주세요";
      }
    }
    steps.push({ key: `round-${r.number}`, label: `${r.number}차 리뷰`, sub, state });
  }

  const docs = o.docs.total ? ` · 서류 ${o.docs.ready}/${o.docs.total}` : "";
  steps.push({
    key: "ready",
    label: "제출 준비",
    sub: tracked ? "완료" : ready ? `제출할 수 있어요${docs}` : `대기${docs}`,
    state: tracked ? "done" : ready ? "current" : "todo",
  });
  steps.push({ key: "submit", label: "제출", sub: tracked ? "제출함" : "대기", state: tracked ? "done" : "todo" });
  return steps;
}
