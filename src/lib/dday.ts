// 접수 기간 → D-day / 진행률. 모든 날짜는 KST 달력 날짜로 비교 (DESIGN.md TimelineBar)
import { kstYmd } from "./kst";

const DAY = 86_400_000;
const dayNumber = (d: Date) => {
  const { year, month, day } = kstYmd(d);
  return Math.round(Date.UTC(year, month - 1, day) / DAY);
};

export type Timeline =
  | { phase: "unknown" } // 날짜 없음 (상시 등)
  | { phase: "closed"; daysAgo: number }
  | { phase: "upcoming"; daysToStart: number }
  | { phase: "open"; daysLeft: number | null; progress: number; urgent: boolean };

export const URGENT_DAYS = 7;

export function timeline(applyStart: Date | null, applyEnd: Date | null, now: Date): Timeline {
  const today = dayNumber(now);
  const start = applyStart ? dayNumber(applyStart) : null;
  const end = applyEnd ? dayNumber(applyEnd) : null;
  if (start === null && end === null) return { phase: "unknown" };
  if (end !== null && today > end) return { phase: "closed", daysAgo: today - end };
  if (start !== null && today < start) return { phase: "upcoming", daysToStart: start - today };
  if (end === null) return { phase: "open", daysLeft: null, progress: 0.5, urgent: false };
  const daysLeft = end - today;
  const progress = start === null || end === start ? 1 : Math.min(1, Math.max(0, (today - start) / (end - start)));
  return { phase: "open", daysLeft, progress, urgent: daysLeft <= URGENT_DAYS };
}

/** 오른쪽 D-day 라벨 */
export function ddayLabel(t: Timeline): string {
  switch (t.phase) {
    case "unknown":
      return "상시";
    case "closed":
      return "마감";
    case "upcoming":
      return `시작 D-${t.daysToStart}`;
    case "open":
      return t.daysLeft === null ? "접수 중" : t.daysLeft === 0 ? "오늘 마감" : `D-${t.daysLeft}`;
  }
}

/** "11.20 – 12.08". 시작·끝 중 하나라도 올해(KST)가 아니면 둘 다 연도를 붙인다: "2026.08.01 – 2027.12.31" */
export function periodLabel(applyStart: Date | null, applyEnd: Date | null, now: Date = new Date()): string | null {
  if (!applyStart && !applyEnd) return null;
  const thisYear = kstYmd(now).year;
  const withYear = [applyStart, applyEnd].some((d) => d && kstYmd(d).year !== thisYear);
  const f = (d: Date) => {
    const { year, month, day } = kstYmd(d);
    const md = `${String(month).padStart(2, "0")}.${String(day).padStart(2, "0")}`;
    return withYear ? `${year}.${md}` : md;
  };
  return `${applyStart ? f(applyStart) : ""} – ${applyEnd ? f(applyEnd) : ""}`.trim();
}

/** 행사 날짜 → "D-17", "오늘", "진행 중", "끝남". 날짜를 모르면 "일정 확인 필요" */
export function eventDdayLabel(start: Date | null, end: Date | null, now: Date): string {
  if (!start) return "일정 확인 필요";
  const today = dayNumber(now);
  const s = dayNumber(start);
  const e = end ? dayNumber(end) : s;
  if (today < s) return `D-${s - today}`;
  if (today > e) return "끝남";
  return s === e ? "오늘" : "진행 중";
}
