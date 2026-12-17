import type { EventStatus } from "./events";
import { EVENT_FIT_LABEL, type EventFitLevel } from "./eventFit";

// 진행 상태 → 표기·색. 컴포넌트는 이 맵만 쓴다 (DESIGN.md 3절, PRD 5절)
export const APPLICATION_STATUSES = [
  "new",
  "triage",
  "interested",
  "drafting",
  "review",
  "applying",
  "submitted",
  "result_pass",
  "result_fail",
  "withdrawn",
  "excluded",
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

type StatusStyle = { label: string; bg: string; fg: string; dot: string; dimmed?: boolean };

export const STATUS_STYLE: Record<ApplicationStatus, StatusStyle> = {
  new: { label: "새 공고", bg: "var(--status-new-bg)", fg: "var(--status-new-fg)", dot: "var(--status-new-dot)" },
  triage: { label: "검토 전", bg: "var(--status-triage-bg)", fg: "var(--status-triage-fg)", dot: "var(--status-triage-dot)" },
  interested: { label: "관심", bg: "var(--status-interested-bg)", fg: "var(--status-interested-fg)", dot: "var(--status-interested-dot)" },
  drafting: { label: "초안 작성 중", bg: "var(--status-drafting-bg)", fg: "var(--status-drafting-fg)", dot: "var(--status-drafting-dot)" },
  review: { label: "리뷰 중", bg: "var(--status-review-bg)", fg: "var(--status-review-fg)", dot: "var(--status-review-dot)" },
  applying: { label: "지원 중", bg: "var(--status-applying-bg)", fg: "var(--status-applying-fg)", dot: "var(--status-applying-dot)" },
  submitted: { label: "제출 완료", bg: "var(--status-submitted-bg)", fg: "var(--status-submitted-fg)", dot: "var(--status-submitted-dot)" },
  result_pass: { label: "선정", bg: "var(--status-submitted-bg)", fg: "var(--status-submitted-fg)", dot: "var(--status-submitted-dot)" },
  result_fail: { label: "미선정", bg: "var(--status-excluded-bg)", fg: "var(--status-excluded-fg)", dot: "var(--status-excluded-dot)" },
  withdrawn: { label: "취소·포기", bg: "var(--status-excluded-bg)", fg: "var(--status-excluded-fg)", dot: "var(--status-excluded-dot)" },
  excluded: { label: "제외", bg: "var(--status-excluded-bg)", fg: "var(--status-excluded-fg)", dot: "var(--status-excluded-dot)", dimmed: true },
};

/** 행사 상태 (공고 상태 색을 다시 쓴다. DESIGN.md 5.7) */
export const EVENT_STATUS_STYLE: Record<EventStatus, StatusStyle> = {
  pending: { ...STATUS_STYLE.triage, label: "검토 전" },
  going: { ...STATUS_STYLE.interested, label: "갈 예정" },
  registered: { ...STATUS_STYLE.new, label: "신청 완료" },
  attended: { ...STATUS_STYLE.submitted, label: "다녀옴" },
  skipped: { ...STATUS_STYLE.excluded, label: "안 감" },
};

/** 행사 추천 (src/lib/eventFit.ts) */
export const EVENT_FIT_STYLE: Record<EventFitLevel, StatusStyle> = {
  good: { ...STATUS_STYLE.submitted, label: EVENT_FIT_LABEL.good },
  maybe: { ...STATUS_STYLE.new, label: EVENT_FIT_LABEL.maybe },
  low: { ...STATUS_STYLE.excluded, label: EVENT_FIT_LABEL.low },
};

/** 날인할 문서(문서 관리) 상태 */
export const SIGN_DOC_STATUS_STYLE: Record<"draft" | "signed", { label: string; bg: string; fg: string }> = {
  draft: { label: "날인 전", bg: "var(--status-review-bg)", fg: "var(--status-review-fg)" },
  signed: { label: "날인 완료", bg: "var(--status-submitted-bg)", fg: "var(--status-submitted-fg)" },
};
