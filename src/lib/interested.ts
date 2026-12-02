// 관심 공고 화면(/interested)의 묶음·정렬·문구. 지원할지 정할 순서를 여기 한 곳에서만 정한다 (docs/plans/interested.md)
import { timeline, type Timeline } from "./dday";
import { kstYmd } from "./kst";

export type InterestedBucket = "closing" | "open" | "upcoming" | "closed";

export const BUCKETS: { key: InterestedBucket; title: string; hint: string }[] = [
  { key: "closing", title: "이번 주에 마감돼요", hint: "D-7 안에 마감하는 공고예요. 마감이 가까운 순으로 정해 주세요." },
  { key: "open", title: "접수 중", hint: "적합도가 높은 순이에요." },
  { key: "upcoming", title: "접수 전", hint: "접수 시작이 가까운 순이에요. 미리 담당자를 정해 둘 수 있어요." },
  { key: "closed", title: "마감 지난 관심 공고", hint: "마감이 지나 지원할 수 없어요. 이미 냈으면 지원 현황에 기록하고, 아니면 정리해 주세요." },
];

export function bucketOf(t: Timeline): InterestedBucket {
  if (t.phase === "closed") return "closed";
  if (t.phase === "upcoming") return "upcoming";
  if (t.phase === "open" && t.urgent) return "closing";
  return "open"; // 접수 중(D-8 이상) · 마감일 없음(상시)
}

type Sortable = { applyStart: Date | null; applyEnd: Date | null; score: number | null };

const asc = (a: Date | null, b: Date | null) => (a && b ? a.getTime() - b.getTime() : a ? -1 : b ? 1 : 0);
const byScore = (a: number | null, b: number | null) => (b ?? -1) - (a ?? -1);

const SORT: Record<InterestedBucket, (a: Sortable, b: Sortable) => number> = {
  closing: (a, b) => asc(a.applyEnd, b.applyEnd) || byScore(a.score, b.score),
  open: (a, b) => byScore(a.score, b.score) || asc(a.applyEnd, b.applyEnd),
  upcoming: (a, b) => asc(a.applyStart, b.applyStart) || byScore(a.score, b.score),
  closed: (a, b) => asc(b.applyEnd, a.applyEnd), // 최근에 마감한 것부터
};

/** 묶음별로 나누고 묶음 안에서 정렬. t는 그 공고의 타임라인 (카드가 다시 계산하지 않게 같이 돌려준다) */
export function groupInterested<T extends Sortable>(items: T[], now: Date): Record<InterestedBucket, (T & { t: Timeline })[]> {
  const out: Record<InterestedBucket, (T & { t: Timeline })[]> = { closing: [], open: [], upcoming: [], closed: [] };
  for (const item of items) {
    const t = timeline(item.applyStart, item.applyEnd, now);
    out[bucketOf(t)].push({ ...item, t });
  }
  for (const k of Object.keys(out) as InterestedBucket[]) out[k].sort(SORT[k]);
  return out;
}

/** 상세의 "확인 필요"와 같은 것: LLM 리스크 + 규칙 검사 메모 (같은 문장은 한 번) */
export function checkItems(risks: unknown, filterNotes: string[]): string[] {
  const list = [...(Array.isArray(risks) ? risks.filter((r): r is string => typeof r === "string") : []), ...filterNotes];
  return [...new Set(list.map((s) => s.trim()).filter(Boolean))];
}

export function stringList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((r): r is string => typeof r === "string" && !!r.trim()) : [];
}

/** "첨부 3개 · 양식 1" / "첨부 없음". 첨부 분류가 대부분 "기타"라 양식 수만 세면 0으로 보인다 */
export function attachmentLabel(kinds: string[]): string {
  if (!kinds.length) return "첨부 없음";
  const forms = kinds.filter((k) => k === "form").length;
  return `첨부 ${kinds.length}개${forms ? ` · 양식 ${forms}` : ""}`;
}

export const EXPIRED_REASON = "마감이 지나 지원하지 않았어요";

/** "테스트 하나 · 3일 전 관심" (KST 날짜 기준). 누가 골랐는지 모르는 예전 기록은 이름 없이 */
export function pickedLabel(at: Date, name: string | null, now: Date): string {
  const day = (d: Date) => {
    const { year, month, day } = kstYmd(d);
    return Date.UTC(year, month - 1, day) / 86_400_000;
  };
  const diff = Math.max(0, Math.round(day(now) - day(at)));
  const when = diff === 0 ? "오늘" : diff === 1 ? "어제" : `${diff}일 전`;
  return `${name ? `${name} · ` : ""}${when} 관심`;
}
