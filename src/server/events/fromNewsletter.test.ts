import { describe, expect, it } from "vitest";
import { parseKstDate } from "@/server/sources/dates";
import { NEWSLETTER_EVENT_CHECK, eventDatesFromPeriod, newsletterEventInput } from "./fromNewsletter";

const line = {
  title: "부산 스타트업 네트워킹 데이",
  text: "부산 스타트업 네트워킹 데이 | 부산창조경제혁신센터 | 12.16(수) 14:00",
  organization: "부산창조경제혁신센터",
  date: "2026-12-16",
  endDate: null,
  time: "14:00",
  href: "https://example.org/event/1?utm_source=newsletter",
};

describe("newsletterEventInput", () => {
  it("줄의 값만 옮기고 장소·마감은 비워 둔다", () => {
    const { input, options, sourceText } = newsletterEventInput(line);
    expect(input).toMatchObject({
      title: "부산 스타트업 네트워킹 데이",
      organizer: "부산창조경제혁신센터",
      startDate: parseKstDate("2026-12-16"),
      endDate: null,
      dateText: "2026.12.16 14:00",
      venue: null,
      url: "https://example.org/event/1",
      checks: [NEWSLETTER_EVENT_CHECK],
    });
    expect(options).toEqual([{ id: null, kind: "visit", label: "참가", applyEnd: null, applyText: null, applyUrl: "https://example.org/event/1", note: null }]);
    expect(sourceText).toBe(line.text);
  });
  it("기간·날짜 없음·제목 없음", () => {
    expect(newsletterEventInput({ ...line, endDate: "2026-12-17", time: null }).input).toMatchObject({ endDate: parseKstDate("2026-12-17"), dateText: "2026.12.16 ~ 2026.12.17" });
    expect(newsletterEventInput({ ...line, date: null, time: null }).input).toMatchObject({ startDate: null, dateText: null });
    expect(newsletterEventInput({ ...line, title: "" }).input.title).toBe(line.text);
    expect(newsletterEventInput({ ...line, href: "not a url" }).input.url).toBeNull();
  });
});

describe("eventDatesFromPeriod", () => {
  it("뉴스레터 공고의 접수 기간 표시에서 행사일을 되읽는다", () => {
    expect(eventDatesFromPeriod("행사 2026.12.16 14:00")).toEqual({ date: "2026-12-16", endDate: null });
    expect(eventDatesFromPeriod("행사 2026.12.16 ~ 2026.12.17")).toEqual({ date: "2026-12-16", endDate: "2026-12-17" });
    expect(eventDatesFromPeriod("~ 2026.12.16")).toEqual({ date: null, endDate: null });
    expect(eventDatesFromPeriod(null)).toEqual({ date: null, endDate: null });
  });
});
