// 행사 → 캘린더 파일(.ics, RFC 5545). 순수 함수. 하루 종일 일정으로 만들고 일시 원문은 설명에 둔다
// (원문 시간은 형식이 제각각이라 시각으로 바꾸지 않는다 — 지어내지 않기)
import { kstYmd } from "./kst";

export type IcsEvent = {
  id: string;
  title: string;
  startDate: Date | null;
  endDate: Date | null;
  dateText: string | null;
  venue: string | null;
  url: string | null; // 행사 페이지
};

const ymd = (d: Date) => {
  const { year, month, day } = kstYmd(d);
  return `${year}${String(month).padStart(2, "0")}${String(day).padStart(2, "0")}`;
};
/** 하루 종일 일정의 DTEND는 마지막 날 다음 날 (끝을 포함하지 않음) */
const nextDay = (d: Date) => {
  const { year, month, day } = kstYmd(d);
  const n = new Date(Date.UTC(year, month - 1, day + 1));
  return `${n.getUTCFullYear()}${String(n.getUTCMonth() + 1).padStart(2, "0")}${String(n.getUTCDate()).padStart(2, "0")}`;
};
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** TEXT 값 이스케이프: \ ; , 줄바꿈 */
export const icsEscape = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** 한 줄을 75바이트(UTF-8)마다 접는다. 글자 중간에서 자르지 않는다 */
export function icsFold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    const limit = out.length ? 74 : 75; // 이어지는 줄은 앞에 공백 한 칸
    if (bytes + n > limit) {
      out.push(cur);
      cur = "";
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

/** 날짜를 모르면 null. appUrl = 카이로스 행사 상세 주소 */
export function eventIcs(e: IcsEvent, appUrl: string | null, now: Date): string | null {
  if (!e.startDate) return null;
  const description = [e.dateText?.trim() ? `일시: ${e.dateText.trim()}` : null, e.url ? `행사 페이지: ${e.url}` : null, appUrl ? `카이로스: ${appUrl}` : null]
    .filter(Boolean)
    .join("\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//BEARING//Kairos//KO",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:event-${e.id}@kairos`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART;VALUE=DATE:${ymd(e.startDate)}`,
    `DTEND;VALUE=DATE:${nextDay(e.endDate ?? e.startDate)}`,
    `SUMMARY:${icsEscape(e.title)}`,
    e.venue?.trim() ? `LOCATION:${icsEscape(e.venue.trim())}` : null,
    description ? `DESCRIPTION:${icsEscape(description)}` : null,
    e.url ? `URL:${e.url}` : null,
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter((l): l is string => l !== null);
  return lines.map(icsFold).join("\r\n") + "\r\n";
}
