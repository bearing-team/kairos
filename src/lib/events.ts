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

export type Deadline =
  | { kind: "date"; date: Date; daysLeft: number; urgent: boolean }
  | { kind: "text"; text: string } // 날짜 없이 "선착순"처럼만 안내된 마감
  | { kind: "unknown" }
  | { kind: "closed" };

/** 가장 먼저 챙길 신청 마감. 우리가 고른 방식이 있으면 그 방식만 본다 */
export function nextDeadline(options: { applyEnd: Date | null; applyText?: string | null; selected: boolean }[], now: Date): Deadline {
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
  const undated = pool.filter((o) => !o.applyEnd);
  if (!pool.length || undated.some((o) => !o.applyText?.trim())) return { kind: "unknown" };
  return undated.length ? { kind: "text", text: undated[0].applyText!.trim() } : { kind: "closed" };
}

/** 행사가 끝났는지 (마지막 날이 어제 이전). 날짜를 모르면 false */
export function eventEnded(start: Date | null, end: Date | null, now: Date): boolean {
  const last = end ?? start;
  return !!last && timeline(null, last, now).phase === "closed";
}

/**
 * 끝난 뒤 사람이 챙길 일. attendance = 갈 예정·신청 완료인데 끝남 (다녀왔는지 정하기),
 * record = 다녀왔는데 기록(메모)이 없음
 */
export function eventFollowUp(e: { status: EventStatus; startDate: Date | null; endDate: Date | null; memo: string | null }, now: Date): "attendance" | "record" | null {
  if (e.status === "attended") return e.memo?.trim() ? null : "record";
  if ((e.status === "going" || e.status === "registered") && eventEnded(e.startDate, e.endDate, now)) return "attendance";
  return null;
}

/** 상세의 주요 버튼. 끝난 행사는 "다녀왔어요"를, 아니면 앞 단계 하나를. 다녀온 뒤에는 없다 */
export function primaryEventAction(status: EventStatus, next: EventStatus[], ended: boolean): EventStatus | null {
  if (status === "attended") return null;
  if (ended) return next.includes("attended") ? "attended" : null;
  return next.find((s) => s !== "skipped" && s !== "pending") ?? null;
}

/** 목록을 달마다 묶는 이름. 올해가 아니면 연도를 붙인다. 날짜를 모르면 "날짜 미정" */
export function eventMonthLabel(start: Date | null, now: Date): string {
  if (!start) return "날짜 미정";
  const { year, month } = kstYmd(start);
  return year === kstYmd(now).year ? `${month}월` : `${year}년 ${month}월`;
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
