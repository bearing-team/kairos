// 상태 전이 규칙 (ARCHITECTURE.md 3절). 서버 액션이 이걸로 검증하고, 화면은 가능한 버튼만 보여 준다
import type { ApplicationStatus } from "./status";

const NEXT: Record<ApplicationStatus, ApplicationStatus[]> = {
  new: ["interested", "triage", "drafting", "applying"],
  triage: ["interested", "drafting", "applying"],
  interested: ["drafting", "applying", "triage"], // triage = 관심 해제
  // review는 리뷰 요청(src/server/reviews.ts)으로만, submitted는 "리뷰 없이 제출"(사유 필수)
  drafting: ["review", "submitted", "applying", "interested", "triage"],
  review: ["submitted", "drafting"],
  // 지원 중 = Kairos 초안 없이 직접 신청하는 중. 제출은 사유 없이
  applying: ["submitted", "drafting", "interested"],
  submitted: ["result_pass", "result_fail", "withdrawn", "review"],
  result_pass: ["submitted", "withdrawn"],
  result_fail: ["submitted"],
  withdrawn: ["submitted"], // 되돌리기
  excluded: ["triage", "interested"], // 다시 검토하기 · 1차 분류 되돌리기
};

/** 제외는 제출 전에만 (사유 필수). 제출한 뒤에는 취소·포기(withdrawn)로 남긴다 */
const EXCLUDABLE = new Set<ApplicationStatus>(["new", "triage", "interested", "drafting", "review", "applying"]);

export function allowedNext(from: ApplicationStatus): ApplicationStatus[] {
  return [...NEXT[from], ...(EXCLUDABLE.has(from) ? (["excluded"] as const) : [])];
}

export type TransitionCheck = { ok: true } | { ok: false; error: string };

export function checkTransition(from: ApplicationStatus, to: ApplicationStatus, reason?: string | null): TransitionCheck {
  if (from === to) return { ok: false, error: "이미 그 상태예요" };
  if (!allowedNext(from).includes(to)) return { ok: false, error: "이 단계에서는 그 상태로 바꿀 수 없어요" };
  if (to === "excluded" && !reason?.trim()) return { ok: false, error: "제외 사유를 적어 주세요" };
  if (to === "withdrawn" && !reason?.trim()) return { ok: false, error: "취소·포기한 이유를 적어 주세요" };
  if (from === "drafting" && to === "submitted" && !reason?.trim()) return { ok: false, error: "리뷰 없이 제출하는 이유를 적어 주세요" };
  return { ok: true };
}

/** 상태별 주요 행동 (DESIGN.md FocusHeroCard·상세 패널) */
export const PRIMARY_ACTION: Partial<Record<ApplicationStatus, { to: ApplicationStatus; label: string }>> = {
  new: { to: "drafting", label: "초안 만들기" },
  triage: { to: "drafting", label: "초안 만들기" },
  interested: { to: "drafting", label: "초안 만들기" },
  drafting: { to: "review", label: "리뷰 요청하기" },
  review: { to: "submitted", label: "제출 완료로 표시" },
  applying: { to: "submitted", label: "제출 완료로 표시" },
  excluded: { to: "triage", label: "다시 검토하기" },
};

/** 제출한 뒤의 상태 = 지원 현황에 나오는 것. 규칙 검사·점수는 더 하지 않는다 */
export const TRACKED: ApplicationStatus[] = ["submitted", "result_pass", "result_fail", "withdrawn"];
export const isTracked = (s: ApplicationStatus) => TRACKED.includes(s);

/** Kairos 밖에서 낸 지원을 기록할 때만 허용하는 변경. 일반 버튼·보드는 checkTransition만 쓴다 */
export function checkRecordSubmission(from: ApplicationStatus): TransitionCheck {
  return isTracked(from) ? { ok: false, error: "이미 제출로 기록한 공고예요" } : { ok: true };
}

/** "진행 중" 탭·카운트에 들어가는 상태 */
export const IN_PROGRESS: ApplicationStatus[] = ["triage", "interested", "drafting", "review", "applying"];
/** 제출 전에 쓰고 있는 것 = 지원 현황 "지원 중" 탭. 초안으로 쓰는 것(drafting·review)과 직접 신청하는 것(applying) */
export const PRE_SUBMIT: ApplicationStatus[] = ["applying", "drafting", "review"];
/** 1차 분류 전 (공고 목록 "분류 전" 탭). 여기서 관심 / 관심 없음(제외)으로 나눈다 */
export const UNSORTED: ApplicationStatus[] = ["new", "triage"];
/** 홈 히어로 후보 (ARCHITECTURE.md 5.3) */
export const HERO_STATUSES: ApplicationStatus[] = ["new", "triage", "interested", "drafting"];
/** "이번 주에 챙길 공고" 대상 상태 */
export const FOCUS_STATUSES: ApplicationStatus[] = ["new", "interested", "drafting", "review", "applying"];
