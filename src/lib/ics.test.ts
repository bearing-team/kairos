import { describe, expect, it } from "vitest";
import { eventIcs, icsEscape, icsFold } from "./ics";

const kst = (ymd: string) => new Date(`${ymd}T00:00:00+09:00`);
const NOW = new Date("2026-12-03T09:00:00Z");
const base = { id: "e1", title: "부산 스타트업 데모데이", startDate: kst("2026-12-16"), endDate: null, dateText: null, venue: null, url: null };

describe("캘린더 파일", () => {
  it("하루짜리: 하루 종일, 끝은 다음 날", () => {
    const ics = eventIcs(base, null, NOW)!;
    expect(ics.split("\r\n")).toEqual([
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//BEARING//Kairos//KO",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      "UID:event-e1@kairos",
      "DTSTAMP:20261203T090000Z",
      "DTSTART;VALUE=DATE:20261216",
      "DTEND;VALUE=DATE:20261217",
      "SUMMARY:부산 스타트업 데모데이",
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ]);
  });
  it("여러 날·달을 넘김, 장소·설명·주소", () => {
    const ics = eventIcs({ ...base, startDate: kst("2026-12-30"), endDate: kst("2026-12-31"), dateText: "12.30(수) 10:00, 12.31(목) 17:00", venue: "벡스코; 제1전시장", url: "https://example.kr/ev" }, "https://kairos.test/events/e1", NOW)!;
    expect(ics).toContain("DTSTART;VALUE=DATE:20261230\r\nDTEND;VALUE=DATE:20270101\r\n");
    expect(ics).toContain("LOCATION:벡스코\\; 제1전시장\r\n");
    expect(ics.replace(/\r\n /g, "")).toContain("DESCRIPTION:일시: 12.30(수) 10:00\\, 12.31(목) 17:00\\n행사 페이지: https://example.kr/ev\\n카이로스: https://kairos.test/events/e1\r\n");
    expect(ics).toContain("URL:https://example.kr/ev\r\n");
  });
  it("날짜를 모르면 만들지 않는다", () => {
    expect(eventIcs({ ...base, startDate: null }, null, NOW)).toBeNull();
  });
  it("이스케이프·접기 (75바이트, 한글을 쪼개지 않음)", () => {
    expect(icsEscape("a\\b;c,d\ne")).toBe("a\\\\b\\;c\\,d\\ne");
    const folded = icsFold(`SUMMARY:${"가".repeat(40)}`);
    const parts = folded.split("\r\n");
    const enc = new TextEncoder();
    expect(parts.every((p) => enc.encode(p).length <= 75)).toBe(true);
    expect(parts.slice(1).every((p) => p.startsWith(" "))).toBe(true);
    expect(parts.map((p, i) => (i ? p.slice(1) : p)).join("")).toBe(`SUMMARY:${"가".repeat(40)}`);
  });
});
