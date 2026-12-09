// 지원 중(제출 전) 화면의 계산. 지원 현황 목록·상세가 같이 쓴다 (docs/briefs/applying.md)
import { timeline } from "./dday";
import type { ApplicationStatus } from "./status";

/** 마감이 이 날 수 안이면 지원 현황 큰 제목에 올린다 */
export const APPLYING_HEADLINE_DAYS = 3;

type Doc = { status: "ready" | "missing" | "na" };

/** 준비할 것 진행률. "해당 없음"은 세지 않는다 */
export function prepProgress(docs: Doc[]): { ready: number; total: number } {
  const counted = docs.filter((d) => d.status !== "na");
  return {
    ready: counted.filter((d) => d.status === "ready").length,
    total: counted.length,
  };
}

/** 지원 중 탭의 진행 줄. 초안은 섹션, 직접 신청은 준비할 것 */
export function preSubmitLine(status: ApplicationStatus, docs: Doc[], draft: { done: number; total: number; checks: number } | null): { text: string; ratio: number | null } {
  if (status === "applying") {
    const p = prepProgress(docs);
    return p.total
      ? {
          text: `준비할 것 ${p.total}개 중 ${p.ready}개`,
          ratio: p.ready / p.total,
        }
      : { text: "준비할 것을 아직 적지 않았어요", ratio: null };
  }
  if (!draft || !draft.total)
    return {
      text: status === "review" ? "리뷰 중" : "초안을 만드는 중",
      ratio: null,
    };
  const checks = draft.checks ? ` · 확인 필요 ${draft.checks}곳` : "";
  return {
    text: `${status === "review" ? "리뷰 중 · " : ""}섹션 ${draft.total}개 중 ${draft.done}개 작성${checks}`,
    ratio: draft.done / draft.total,
  };
}

/** 마감이 가장 가까운 지원 중 하나 (오늘 포함 APPLYING_HEADLINE_DAYS일 안) → "○○ 마감이 이틀 남았어요" */
export function applyingHeadline(rows: { title: string; applyStart: Date | null; applyEnd: Date | null }[], now: Date): string | null {
  let best: { title: string; days: number } | null = null;
  for (const r of rows) {
    const t = timeline(r.applyStart, r.applyEnd, now);
    if (t.phase !== "open" || t.daysLeft === null || t.daysLeft > APPLYING_HEADLINE_DAYS) continue;
    if (!best || t.daysLeft < best.days) best = { title: r.title, days: t.daysLeft };
  }
  if (!best) return null;
  const name = shortTitle(best.title);
  return best.days === 0 ? `${name} 오늘 마감이에요` : `${name} 마감이 ${DAYS[best.days] ?? `${best.days}일`} 남았어요`;
}

const DAYS: Record<number, string> = { 1: "하루", 2: "이틀", 3: "사흘" };

/** 큰 제목에 넣을 짧은 이름: 연도·차수·괄호·"모집 공고" 같은 꼬리를 뺀다. 남는 게 없으면 원래 제목 */
export function shortTitle(title: string): string {
  const s = title
    .replace(/\([^)]*\)|\[[^\]]*\]|「|」|『|』/g, " ")
    .replace(/^\s*20\d{2}년?\s*/, "")
    .replace(/^\s*(제?\s*\d+\s*차)\s*/, "")
    .replace(/\s*(참여|참가|입주)?\s*(기업|팀|자)?\s*(모집|선정)\s*(공고|안내)?\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  const short = s.split(" ").slice(0, 3).join(" ");
  return short || title;
}
