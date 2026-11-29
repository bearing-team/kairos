import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { EventExtract, EventExtractInput } from "@/server/prompts/event-extract.v1";
import { cleanEventUrl, isGoogleForm, isoToKstDay, readEventPage, readStructuredEvents } from "./eventPage";
import { reconcile, urlsIn } from "./extract";

const fx = (f: string) => readFileSync(path.join(__dirname, "../../../fixtures/events", f), "utf8");
const FORM = "https://forms.gle/zD5PwWs3XMY1iBWz5";
const ld = (v: unknown) => `<html><head><script type="application/ld+json">${JSON.stringify(v)}</script></head><body>본문</body></html>`;

const base: EventExtract = {
  isEvent: true, title: "행사", organizer: null, startDate: null, endDate: null, dateText: null, venue: null, region: null, target: null, summary: null, options: [], checks: [],
};
const option = (o: Partial<EventExtract["options"][number]>) => ({ kind: "visit" as const, label: "참관", applyEnd: null, applyText: null, applyUrl: null, note: null, ...o });

describe("행사 페이지", () => {
  it("컴업: 본문이 비어 있어도 JSON-LD에서 날짜·장소를 읽는다", () => {
    const page = readEventPage(fx("comeup-20261129.html"), "https://www.comeup.org/");
    expect(page.structured).toHaveLength(1);
    expect(page.structured[0]).toMatchObject({ title: "COMEUP 2026", startDate: "2026-12-09", endDate: "2026-12-11", organizer: "COMEUP" });
    expect(page.structured[0].venue).toContain("COEX");
    const f = reconcile(null, { url: "https://www.comeup.org/", page, notice: null });
    expect(f).toMatchObject({ title: "COMEUP 2026", startDate: "2026-12-09", endDate: "2026-12-11", options: [] });
  });

  it("@graph, 하위 유형, 온라인 장소를 읽고 다른 유형과 깨진 JSON은 건너뛴다", () => {
    const html =
      `<script type="application/ld+json">{ 깨짐</script>` +
      ld({ "@graph": [{ "@type": "WebSite", name: "사이트" }, { "@type": ["Thing", "BusinessEvent"], name: "데모데이", startDate: "2026-12-01", location: [{ "@type": "Place", name: "센텀", address: { addressRegion: "부산광역시" } }, { "@type": "VirtualLocation" }] }, { "@type": "EventSeries", name: "시리즈" }] });
    expect(readStructuredEvents(html, "https://example.com/")).toEqual([
      { title: "데모데이", organizer: null, startDate: "2026-12-01", endDate: null, venue: "센텀, 부산광역시 / 온라인", region: "부산", summary: null, url: null },
    ]);
  });

  it("시간대가 있으면 KST 날짜로", () => {
    expect(isoToKstDay("2026-12-08T16:00:00Z")).toBe("2026-12-09");
    expect(isoToKstDay("2026-12-09T13:00:00")).toBe("2026-12-09");
    expect(isoToKstDay("2026-02-30")).toBeNull();
    expect(isoToKstDay("미정")).toBeNull();
  });

  it("신청 관련 링크만 절대 주소로 모은다", () => {
    const page = readEventPage(`<body><a href="/register">참가 신청</a><a href="/about">소개</a><a href="javascript:apply()">신청</a></body>`, "https://example.com/e/1");
    expect(page.links).toEqual([{ text: "참가 신청", href: "https://example.com/register" }]);
  });
});

describe("주소", () => {
  it("추적 값만 빼고 필요한 값은 남긴다", () => {
    expect(cleanEventUrl("https://www.comeup.org/?utm_source=google&gad_source=1&gbraid=a&gclid=b#top")).toBe("https://www.comeup.org/");
    expect(cleanEventUrl("https://example.com/view?id=3&utm_medium=x")).toBe("https://example.com/view?id=3");
    expect(() => cleanEventUrl("javascript:alert(1)")).toThrow();
  });
  it("구글폼을 알아본다", () => {
    expect(isGoogleForm(FORM)).toBe(true);
    expect(isGoogleForm("https://docs.google.com/forms/d/e/abc/viewform")).toBe(true);
    expect(isGoogleForm("https://docs.google.com/document/d/abc")).toBe(false);
  });
  it("안내문에서 주소를 찾는다", () => {
    expect(urlsIn(fx("lips-connect-up.txt"))).toEqual([FORM]);
    expect(urlsIn("신청(https://a.kr/x). 끝")).toEqual(["https://a.kr/x"]);
  });
});

describe("LLM 결과 검사", () => {
  const notice: EventExtractInput = { url: null, page: null, notice: fx("lips-connect-up.txt") };

  it("입력에 있는 신청 주소만 남기고 없는 마감일은 채우지 않는다", () => {
    const f = reconcile({ ...base, startDate: "2026-12-16", options: [option({ applyUrl: FORM }), option({ label: "부스", applyUrl: "https://forms.gle/made-up" })] }, notice);
    expect(f.startDate).toBe("2026-12-16");
    expect(f.options.map((o) => [o.applyUrl, o.applyEnd])).toEqual([[FORM, null], [null, null]]);
  });

  it("없는 날짜와 거꾸로 된 기간은 비운다", () => {
    expect(reconcile({ ...base, startDate: "2026-02-30", endDate: "2026-03-01" }, notice)).toMatchObject({ startDate: null, endDate: null });
    expect(reconcile({ ...base, startDate: "2026-12-16", endDate: "2026-12-10" }, notice)).toMatchObject({ startDate: "2026-12-16", endDate: null });
  });

  const one = { title: "COMEUP 2026", organizer: null, startDate: "2026-12-09", endDate: "2026-12-11", venue: "COEX", region: null, summary: null, url: null };
  const pageInput = (structured: (typeof one)[]): EventExtractInput => ({ url: "https://x.kr/", notice: null, page: { title: null, text: "", links: [], structured } });

  it("구조화 데이터와 날짜가 다르면 그 값을 쓰고 확인 필요에 남긴다", () => {
    const f = reconcile({ ...base, startDate: "2026-12-10" }, pageInput([one]));
    expect(f).toMatchObject({ startDate: "2026-12-09", endDate: "2026-12-11", venue: "COEX" });
    expect(f.checks[0]).toContain("안내 2026-12-10");
    expect(reconcile({ ...base, startDate: "2026-12-09", endDate: "2026-12-11" }, pageInput([one])).checks).toEqual([]);
  });

  it("행사가 여러 개인 페이지면 덮어쓰지 않는다", () => {
    expect(reconcile({ ...base, startDate: "2026-12-20" }, pageInput([one, { ...one, title: "다른 행사" }]))).toMatchObject({ startDate: "2026-12-20", venue: null });
  });
});
