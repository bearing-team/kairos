// 행사 알림 (PRD F7.4): 무엇을 오늘 알릴지, 문구. DB·네트워크 없음 → 테스트 가능
// - 신청 마감: 검토 전·갈 예정, 마감 D-3·D-1 (고른 방식이 있으면 그 방식만). 신청 완료·안 감은 보내지 않는다
// - 전날: 갈 예정·신청 완료, 행사 전날 (못 보냈으면 당일 아침)
// - 끝난 뒤: 갈 예정·신청 완료로 남은 행사, 끝난 다음 날 (못 보냈으면 3일 뒤까지) 한 번
import { timeline } from "@/lib/dday";
import { eventDateLabel, type EventStatus } from "@/lib/events";
import { EVENT_FIT_LABEL, type EventFitLevel } from "@/lib/eventFit";
import { kstDateString, kstYmd } from "@/lib/kst";
import { esc, link } from "./slack";

export type AlertEvent = {
  id: string;
  title: string;
  url: string | null; // 행사 페이지
  status: EventStatus;
  startDate: Date | null;
  endDate: Date | null;
  dateText: string | null;
  venue: string | null;
  attendeeIds: string[];
  fitLevel?: EventFitLevel | null; // 추천 (검토 전 행사의 신청 마감 줄에 붙인다)
  options: { id: string; label: string; applyEnd: Date | null; applyUrl: string | null; selected: boolean }[];
};

export type EventAlertKind = "apply" | "eve" | "after";
export type EventAlertDue = {
  event: AlertEvent;
  kind: EventAlertKind;
  itemKey: string; // EventAlert.itemKey
  date: string; // KST "2026-12-08"
  bucket: number;
  daysLeft: number; // 신청 마감·행사까지 남은 날 (끝난 뒤는 지난 날을 음수로)
  option: AlertEvent["options"][number] | null;
};
export type SentEventAlert = { itemKey: string; date: string; bucket: number };

export const APPLY_BUCKETS = [3, 1] as const;
const AFTER_DAYS = 3; // 끝난 뒤 알림을 놓쳤을 때 며칠 뒤까지 보낼지

/** 신청 마감까지 남은 날이 들어가는 구간 (D-3·D-2 → 3, D-1·오늘 → 1). 더 멀거나 지났으면 null */
export function applyBucket(daysLeft: number): number | null {
  if (daysLeft < 0 || daysLeft > 3) return null;
  return daysLeft <= 1 ? 1 : 3;
}

const dayDiff = (from: Date, to: Date) => {
  const a = kstYmd(from);
  const b = kstYmd(to);
  return Math.round((Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86_400_000);
};

/** 오늘 알릴 것. sent = 이 행사에 이미 보낸 기록 */
export function eventAlertsDue(e: AlertEvent, sent: SentEventAlert[], now: Date): EventAlertDue[] {
  const out: EventAlertDue[] = [];
  const push = (d: Omit<EventAlertDue, "event">) => {
    if (!sent.some((s) => s.itemKey === d.itemKey && s.date === d.date && s.bucket === d.bucket)) out.push({ event: e, ...d });
  };

  if (e.status === "pending" || e.status === "going") {
    const chosen = e.options.filter((o) => o.selected);
    for (const o of chosen.length ? chosen : e.options) {
      if (!o.applyEnd) continue;
      const t = timeline(null, o.applyEnd, now);
      if (t.phase !== "open" || t.daysLeft === null) continue;
      const bucket = applyBucket(t.daysLeft);
      if (bucket !== null) push({ kind: "apply", itemKey: `apply:${o.id}`, date: kstDateString(o.applyEnd), bucket, daysLeft: t.daysLeft, option: o });
    }
  }

  if ((e.status === "going" || e.status === "registered") && e.startDate) {
    const toStart = dayDiff(now, e.startDate);
    if (toStart === 1 || toStart === 0) push({ kind: "eve", itemKey: "eve", date: kstDateString(e.startDate), bucket: 0, daysLeft: toStart, option: null });
    const last = e.endDate ?? e.startDate;
    const ago = dayDiff(last, now);
    if (ago >= 1 && ago <= AFTER_DAYS) push({ kind: "after", itemKey: "after", date: kstDateString(last), bucket: 0, daysLeft: -ago, option: null });
  }
  return out;
}

const md = (d: Date) => {
  const { month, day } = kstYmd(d);
  return `${String(month).padStart(2, "0")}.${String(day).padStart(2, "0")}`;
};
const eventUrl = (id: string, base: string | null) => (base ? `${base}/events/${id}` : null);

/** 한 줄. people = mention() 결과 (갈 구성원). 검토 전 행사는 아무도 멘션하지 않는다 */
function line(d: EventAlertDue, people: string[], base: string | null): string {
  const e = d.event;
  const name = link(eventUrl(e.id, base) ?? e.url, e.title);
  const who = people.join(" ");
  if (d.kind === "apply") {
    const o = d.option!;
    const when = d.daysLeft === 0 ? "*오늘 마감*" : `*D-${d.daysLeft}* (${md(o.applyEnd!)})`;
    const label = o.label.trim() ? `${esc(o.label.trim())} 신청` : "신청";
    const ask =
      e.status === "pending"
        ? `갈지 정해 주세요${e.fitLevel ? ` (추천: ${EVENT_FIT_LABEL[e.fitLevel]})` : ""}`
        : [who, "신청했으면 ‘신청 완료’로 바꿔 주세요"].filter(Boolean).join(" ");
    return `• ${name} ${label} 마감 ${when} · ${ask}${o.applyUrl ? ` · ${link(o.applyUrl, "신청하기")}` : ""}`;
  }
  if (d.kind === "eve") {
    const when = e.dateText?.trim() ? esc(e.dateText.trim()) : eventDateLabel(e.startDate, e.endDate);
    const facts = [when, e.venue?.trim() ? esc(e.venue.trim()) : null, who || null, e.url ? link(e.url, "행사 페이지") : null].filter(Boolean);
    return `• ${name} ${d.daysLeft === 0 ? "*오늘*이에요" : "*내일*이에요"} — ${facts.join(" · ")}`;
  }
  return `• ${name} 끝났어요 — ${[who, "다녀왔는지 표시하고 기록을 남겨 주세요"].filter(Boolean).join(" ")}`;
}

const ORDER: Record<EventAlertKind, number> = { eve: 0, apply: 1, after: 2 };

/** mentionsOf(event) = 그 행사의 갈 구성원 mention() 목록 */
export function eventAlertText(due: EventAlertDue[], mentionsOf: (e: AlertEvent) => string[], base: string | null): string {
  if (!due.length) return "";
  const sorted = [...due].sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || a.daysLeft - b.daysLeft || a.event.title.localeCompare(b.event.title, "ko"));
  return [`*챙길 행사 ${due.length}건*`, ...sorted.map((d) => line(d, d.event.status === "pending" ? [] : mentionsOf(d.event), base))].join("\n");
}

// ── 주간 다이제스트 "갈 만한 행사" ─────────────────────────

export const DIGEST_EVENTS_MAX = 5;
export type DigestEvent = { id: string; title: string; url: string | null; applyEnd: Date; daysLeft: number; fitLevel?: EventFitLevel | null };

/** 이번 주·다음 주(일요일까지) 안에 신청이 끝나는지. now 기준 남은 날로 본다 */
export function inDigestWeeks(daysLeft: number, now: Date): boolean {
  const weekday = new Date(now.getTime() + 9 * 3600e3).getUTCDay(); // KST 0=일
  return daysLeft >= 0 && daysLeft <= ((7 - weekday) % 7) + 7;
}

/** 다이제스트 끝에 붙는 묶음. 행사가 없으면 줄을 만들지 않는다 */
export function digestEventLines(events: DigestEvent[], base: string | null): string[] {
  if (!events.length) return [];
  return [
    `*신청 마감이 다가오는 검토 전 행사 ${events.length}개*`,
    ...events.map(
      (e) => `• ${link(eventUrl(e.id, base) ?? e.url, e.title)} — ${md(e.applyEnd)} 신청 마감 (${e.daysLeft === 0 ? "오늘 마감" : `D-${e.daysLeft}`})${e.fitLevel ? ` · ${EVENT_FIT_LABEL[e.fitLevel]}` : ""}`,
    ),
  ];
}
