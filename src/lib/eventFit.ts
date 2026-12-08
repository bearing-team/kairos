// 행사 추천 표기·규칙 (화면·서버 공통, 순수). LLM 추천은 src/server/events/fit.ts
// 규칙은 확실할 때만 짚고 제외하지 않는다 (공고 하드필터와 같은 원칙)
import { normalizeRegion } from "./region";

export const EVENT_FITS = ["good", "maybe", "low"] as const;
export type EventFitLevel = (typeof EVENT_FITS)[number];
export const EVENT_FIT_LABEL: Record<EventFitLevel, string> = { good: "가 볼 만해요", maybe: "살펴볼 만해요", low: "우선순위 낮아요" };

/** 붙어 있는 광역 지자체 (오가기 쉬운 곳). 여기 없으면 "멀어요"로 짚는다 */
const NEARBY: Record<string, string[]> = { 부산: ["울산", "경남"], 울산: ["부산", "경남"], 경남: ["부산", "울산"] };

const ONLINE = /온라인|비대면|zoom|줌|웨비나|유튜브|라이브\s*스트리밍/i;
const PRE_FOUNDER_ONLY = /예비\s*창업자/;
const COMPANY_TARGET = /기업|스타트업|창업자(?!\s*\(예비)|사업자|대표|재직|임직원|누구나|제한\s*없/;

/** 우리 지역에서 갈 만한 지역인지 (같은 곳이거나 붙어 있는 곳). 어느 한쪽을 모르면 true */
export function isReachableRegion(ours: string | null, theirs: string | null): boolean {
  const a = normalizeRegion(ours);
  const b = normalizeRegion(theirs);
  return !a || !b || a === b || (NEARBY[a] ?? []).includes(b);
}

/** 온라인으로 열리는 행사로 보이는지 */
export const looksOnline = (text: string) => ONLINE.test(text);

export type FitCompany = { region: string | null; foundedAt: Date | null; bizType: "corporation" | "individual" | null };
export type FitEvent = { region: string | null; venue: string | null; dateText: string | null; target: string | null; title: string };

/**
 * 규칙으로 짚을 점. 회사·행사 지역을 둘 다 알고 서로 멀 때, 대상이 예비창업자만이고 우리는 이미 창업했을 때만.
 * 온라인 행사는 지역을 보지 않는다
 */
export function eventRuleNotes(c: FitCompany, e: FitEvent): string[] {
  const notes: string[] = [];
  const ours = normalizeRegion(c.region);
  const theirs = normalizeRegion(e.region);
  const online = looksOnline([e.venue, e.dateText, e.title].filter(Boolean).join(" "));
  if (!isReachableRegion(ours, theirs) && !online) notes.push(`${theirs}에서 열려요 (${ours}에서 멀어요)`);
  const target = e.target?.trim() ?? "";
  if (target && PRE_FOUNDER_ONLY.test(target) && !COMPANY_TARGET.test(target.replace(PRE_FOUNDER_ONLY, "")) && (c.foundedAt || c.bizType)) {
    notes.push("예비창업자 대상이에요 (우리는 이미 창업했어요)");
  }
  return notes;
}
