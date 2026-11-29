// 행사 표기·상태 규칙 (화면·서버 공통, 순수). 색은 src/lib/status.ts
import { timeline } from "./dday";
import { kstYmd } from "./kst";

export const EVENT_STATUSES = ["pending", "going", "registered", "attended", "skipped"] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export const EVENT_OPTION_KINDS = ["visit", "booth", "meeting", "pitch", "other"] as const;
export type EventOptionKind = (typeof EVENT_OPTION_KINDS)[number];
export const EVENT_OPTION_LABEL: Record<EventOptionKind, string> = { visit: "참관", booth: "부스", meeting: "상담", pitch: "발표", other: "기타" };

const NEXT: Record<EventStatus, EventStatus[]> = {
  pending: ["going", "registered", "skipped"],
  going: ["registered", "attended", "pending", "skipped"],
  registered: ["attended", "going", "skipped"],
  attended: ["registered", "going"], // 잘못 눌렀을 때 되돌리기
  skipped: ["pending", "going"],
};

export const allowedEventNext = (from: EventStatus) => NEXT[from];
export const isEventStatus = (v: unknown): v is EventStatus => typeof v === "string" && (EVENT_STATUSES as readonly string[]).includes(v);

export function checkEventTransition(from: EventStatus, to: EventStatus, startDate: Date | null, now: Date, reason?: string | null): { ok: true } | { ok: false; message: string } {
  if (from === to) return { ok: false, message: "이미 그 상태예요" };
  if (!NEXT[from].includes(to)) return { ok: false, message: "이 단계에서는 그 상태로 바꿀 수 없어요" };
  if (to === "skipped" && !reason?.trim()) return { ok: false, message: "안 가는 이유를 적어 주세요" };
  if (to === "attended" && timeline(startDate, null, now).phase === "upcoming") return { ok: false, message: "아직 시작하지 않은 행사예요" };
  return { ok: true };
}

export type Deadline = { kind: "date"; date: Date; daysLeft: number; urgent: boolean } | { kind: "unknown" } | { kind: "closed" };

/** 가장 먼저 챙길 신청 마감. 우리가 고른 방식이 있으면 그 방식만 본다 */
export function nextDeadline(options: { applyEnd: Date | null; selected: boolean }[], now: Date): Deadline {
  const chosen = options.filter((o) => o.selected);
  const pool = chosen.length ? chosen : options;
  let best: Extract<Deadline, { kind: "date" }> | null = null;
  for (const o of pool) {
    if (!o.applyEnd) continue;
    const t = timeline(null, o.applyEnd, now);
    if (t.phase !== "open" || t.daysLeft === null) continue;
    if (!best || t.daysLeft < best.daysLeft) best = { kind: "date", date: o.applyEnd, daysLeft: t.daysLeft, urgent: t.urgent };
  }
  if (best) return best;
  return !pool.length || pool.some((o) => !o.applyEnd) ? { kind: "unknown" } : { kind: "closed" };
}

/** "12.16(수)", "12.09(수) – 12.11(금)" */
export function eventDateLabel(start: Date | null, end: Date | null): string | null {
  const f = (d: Date) => {
    const { month, day } = kstYmd(d);
    return `${String(month).padStart(2, "0")}.${String(day).padStart(2, "0")}(${weekday(d)})`;
  };
  if (!start) return null;
  return end && end.getTime() !== start.getTime() ? `${f(start)} – ${f(end)}` : f(start);
}

export const weekday = (d: Date) => new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", weekday: "short" }).format(d);

/** 같은 행사인지 보는 키. 지역 머리말([부산] 등)은 다른 행사일 수 있어 남긴다 */
export function eventDedupeKey(title: string, startDate: string | null): string {
  return `${title.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")}|${startDate ?? ""}`;
}
