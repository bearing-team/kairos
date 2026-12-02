// 초안 작업 상태 (순수). 초안 화면·보드·서버 액션이 같이 쓴다
import { daysUntil } from "./tracking";

/** 이 시간이 넘도록 준비·쓰는 중이면 멈춘 것으로 본다 (서버가 중간에 꺼진 경우) */
export const STALE_MS = 15 * 60 * 1000;

/** AI가 새로 써야 하는 섹션: 비어 있거나, 쓰다가 실패했고 남은 글이 없는 것. 사람이 쓴 글·실패한 다시 쓰기의 이전 글은 덮어쓰지 않는다 */
export const needsWriting = (s: { status: string; content: string }) => (s.status === "empty" || s.status === "failed") && !s.content.trim();

export type DraftWork = "working" | "failed" | null;

/** 보드 카드에 보여 줄 초안 상태. 오래 멈춘 준비·쓰는 중은 실패로 */
export function draftWork(d: { status: string; updatedAt: Date } | null | undefined, now: Date): DraftWork {
  if (!d) return null;
  if (d.status === "failed") return "failed";
  if (d.status === "preparing" || d.status === "generating") return now.getTime() - d.updatedAt.getTime() > STALE_MS ? "failed" : "working";
  return null;
}

/** AI 요청 실패를 사람이 할 일로. status는 HTTP 상태(연결 실패면 undefined) */
export function aiErrorText(e: { kind: "rate" | "auth" | "api" | "other"; status?: number; message?: string }): string {
  if (e.kind === "rate") return "AI 요청이 몰렸어요. 1~2분 뒤 다시 해 주세요";
  if (e.kind === "auth") return "Anthropic 연결 키가 맞지 않아요. 회사 프로필 → 연결 키를 확인해 주세요";
  if (e.kind === "api") {
    if (e.status === undefined || e.status >= 500) return "AI 서버가 잠시 응답하지 않았어요. 잠시 뒤 다시 해 주세요";
    return `AI 요청이 거절됐어요 (${e.status}). 계속 그러면 개발팀에 알려 주세요`;
  }
  return (e.message ?? "알 수 없는 오류").slice(0, 200);
}

/** 리뷰 카드 한 줄: "요청 3일째 · 기한 지남". 기한은 답을 기다리는 동안만 */
export function reviewAge(o: { requestedAt: Date; dueAt: Date | null; waiting: boolean }, now: Date): { text: string; overdue: boolean } {
  const days = -daysUntil(o.requestedAt, now);
  const parts = [days <= 0 ? "오늘 요청" : `요청 ${days + 1}일째`];
  let overdue = false;
  if (o.waiting && o.dueAt) {
    const left = daysUntil(o.dueAt, now);
    if (left < 0) {
      parts.push("기한 지남");
      overdue = true;
    } else if (left === 0) parts.push("오늘 기한");
  }
  return { text: parts.join(" · "), overdue };
}

/** 보드 거르기 "내 차례": 지금 차례인 사람(초안 작성은 담당자, 리뷰는 단계에 따라)에 내가 있다 */
export const isMyTurn = (c: { people: { id: string }[] }, meId: string) => c.people.some((p) => p.id === meId);
