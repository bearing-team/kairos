// 리뷰 단계 계산 (순수). 초안 화면·보드·홈·Slack이 모두 이걸 쓴다. 상태를 늘리지 않고 마지막 차수로만 정한다
import { kstDateString } from "./kst";
import type { ApplicationStatus } from "./status";

export type ReviewVerdict = "approved" | "changes";
export const VERDICT_LABEL: Record<ReviewVerdict, string> = { approved: "승인", changes: "수정 요청" };

export type ReviewPhase =
  | "unassigned" // 차수가 없음
  | "outdated" // 차수의 초안이 최신 버전이 아님
  | "waiting" // 답하지 않은 리뷰어가 있음
  | "fixing" // 수정 요청이 있음
  | "ready" // 승인만 있음
  | "stalled"; // 모두 거절하거나 취소됨

type Answer = { status: string; verdict: ReviewVerdict | null };
export type RoundLike = { draftId: string; requests: Answer[] };

export const isPending = (r: Answer) => r.status === "open";
export const hasVerdict = (r: Answer, v: ReviewVerdict) => r.status === "done" && r.verdict === v;

/** 위에서부터 처음 맞는 것 (docs/REVIEW-PROCESS.md 3.4) */
export function reviewPhase(round: RoundLike | null, latestDraftId: string | null): ReviewPhase {
  if (!round) return "unassigned";
  if (round.draftId !== latestDraftId) return "outdated";
  if (round.requests.some(isPending)) return "waiting";
  if (round.requests.some((r) => hasVerdict(r, "changes"))) return "fixing";
  if (round.requests.some((r) => hasVerdict(r, "approved"))) return "ready";
  return "stalled";
}

export const PHASE_LABEL: Record<ReviewPhase, string> = {
  unassigned: "리뷰어를 정해 주세요",
  outdated: "새 초안이라 다시 리뷰가 필요해요",
  waiting: "리뷰 기다리는 중",
  fixing: "고치는 중",
  ready: "제출할 수 있어요",
  stalled: "리뷰어를 다시 정해 주세요",
};

/** 카드 한 줄: "B님 리뷰 기다리는 중 · 수정 요청 1명" */
export function phaseLine(phase: ReviewPhase, o: { pending: string[]; changes: number; owner: string | null }): string {
  if (phase === "waiting") {
    const who = o.pending.length > 1 ? `${o.pending[0]}님 외 ${o.pending.length - 1}명` : `${o.pending[0] ?? "리뷰어"}님`;
    return `${who} ${PHASE_LABEL.waiting}${o.changes ? ` · 수정 요청 ${o.changes}명` : ""}`;
  }
  if (phase === "fixing") return `수정 요청 ${o.changes}명${o.owner ? ` · ${o.owner}님 차례` : " · 담당자를 정해 주세요"}`;
  return PHASE_LABEL[phase];
}

// ── 본 내용과 지금 내용 ─────────────────────────────

export type SeenSection = { sectionId: string; content: string };
export type SectionLike = { id: string; title: string; content: string };

/** 바뀐 섹션·칸 하나. before는 그때 본 내용 (없던 칸이면 빈 글자) */
export type Change = { id: string; title: string; before: string };

/** 리뷰 결과를 보낸 뒤 바뀐 섹션·칸 (지금 있는 것 기준) */
export function changedSince(seen: SeenSection[], now: SectionLike[]): Change[] {
  const before = new Map(seen.map((s) => [s.sectionId, s.content]));
  return now.filter((s) => before.get(s.id) !== s.content).map(({ id, title }) => ({ id, title, before: before.get(id) ?? "" }));
}

/** 본 사람이 여럿이면 합친다. 같은 곳은 가장 먼저 본 내용과 비교해야 바뀐 것이 모두 보인다 (seens는 오래된 순) */
export function changedSinceAny(seens: SeenSection[][], now: SectionLike[]): Change[] {
  const changed = new Map<string, Change>();
  for (const seen of seens) for (const c of changedSince(seen, now)) if (!changed.has(c.id)) changed.set(c.id, c);
  return now.flatMap((s) => changed.get(s.id) ?? []);
}

/** DB의 Json → SeenSection[]. 모양이 다르면 null */
export function parseSeen(v: unknown): SeenSection[] | null {
  if (!Array.isArray(v)) return null;
  const ok = v.every((x) => x && typeof x === "object" && typeof (x as SeenSection).sectionId === "string" && typeof (x as SeenSection).content === "string");
  return ok ? (v as SeenSection[]) : null;
}

// ── 초안 진행 ─────────────────────────────

/** 내용이 있는 칸만 센다. 빈 칸은 확인 필요에서 빼서 두 번 세지 않는다 */
export function draftCounts(sections: { content: string; needsCheck: string[] }[]) {
  const filled = sections.filter((s) => s.content.trim());
  return { total: sections.length, filled: filled.length, empty: sections.length - filled.length, checks: filled.reduce((n, s) => n + s.needsCheck.length, 0) };
}

// ── 기한 ─────────────────────────────

const DAY = 86_400_000;

/** 리뷰 기한 기본값: 공고 마감 2일 전(KST). 이미 지났으면 오늘, 마감을 모르면 빈 값 */
export function defaultReviewDue(applyEnd: Date | null, now: Date): string {
  if (!applyEnd) return "";
  const due = kstDateString(new Date(applyEnd.getTime() - 2 * DAY));
  const today = kstDateString(now);
  return due < today ? today : due;
}

// ── 제출 ─────────────────────────────

/** 승인이 끝나지 않은 채 제출하면 사유가 필요하다 */
/** 직접 신청한 지원(applying)은 Kairos 리뷰가 없으니 묻지 않는다 */
export const submitNeedsReason = (status: ApplicationStatus, phase: ReviewPhase) => status !== "applying" && !(status === "review" && phase === "ready");

export type SubmitFacts = {
  status: ApplicationStatus;
  phase: ReviewPhase;
  round: number | null;
  approved: number;
  changes: number;
  pending: number;
  changedAfter: number;
  openComments: number;
  empty: number;
  checks: number;
  docsMissing: number;
};

/** 제출할 때 기록에 남기는 사실. 예: "2차 리뷰 1명 승인 · 승인 뒤 2곳 수정 · 확인 필요 1곳" */
export function submitFactsText(f: SubmitFacts): string {
  const parts: string[] = [];
  if (f.status === "applying") parts.push("직접 신청");
  else if (f.status !== "review" || f.round === null) parts.push("리뷰 없이 제출");
  else {
    const answers = [f.approved ? `${f.approved}명 승인` : "", f.changes ? `${f.changes}명 수정 요청` : "", f.pending ? `${f.pending}명 답 없음` : ""].filter(Boolean);
    parts.push(`${f.round}차 리뷰 ${answers.join(", ") || "결과 없음"}`);
    if (f.phase === "outdated") parts.push("리뷰한 뒤 새 초안을 만듦");
    else if (f.changedAfter) parts.push(`승인 뒤 ${f.changedAfter}곳 수정`);
  }
  if (f.openComments) parts.push(`열린 코멘트 ${f.openComments}개`);
  if (f.empty) parts.push(`빈 칸 ${f.empty}`);
  if (f.checks) parts.push(`확인 필요 ${f.checks}곳`);
  if (f.docsMissing) parts.push(`준비 안 된 서류 ${f.docsMissing}개`);
  return parts.join(" · ");
}
