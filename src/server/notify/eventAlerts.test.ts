import { describe, expect, it } from "vitest";
import { applyBucket, digestEventLines, eventAlertsDue, eventAlertText, inDigestWeeks, type AlertEvent } from "./eventAlerts";
import { digestText } from "./messages";

const kst = (ymd: string) => new Date(`${ymd}T00:00:00+09:00`);
const NOW = new Date("2026-12-07T00:07:00Z"); // 월 09:07 KST
const opt = (o: Partial<AlertEvent["options"][number]> = {}) => ({ id: "o1", label: "참관", applyEnd: kst("2026-12-10"), applyUrl: null, selected: false, ...o });
const ev = (o: Partial<AlertEvent> = {}): AlertEvent => ({
  id: "e1", title: "부산 스타트업 데모데이", url: "https://example.kr/ev", status: "pending",
  startDate: kst("2026-12-16"), endDate: null, dateText: null, venue: null, attendeeIds: [], options: [opt()], ...o,
});
const kinds = (e: AlertEvent, sent = [] as { itemKey: string; date: string; bucket: number }[], now = NOW) =>
  eventAlertsDue(e, sent, now).map((d) => `${d.kind}:${d.itemKey}:${d.date}:${d.bucket}`);

describe("신청 마감 구간", () => {
  it("D-3·D-2 → 3, D-1·오늘 → 1, 그 밖은 없음", () => {
    expect([4, 3, 2, 1, 0, -1].map(applyBucket)).toEqual([null, 3, 3, 1, 1, null]);
  });
});

describe("오늘 알릴 행사", () => {
  it("검토 전 행사의 신청 마감 D-3", () => {
    expect(kinds(ev())).toEqual(["apply:apply:o1:2026-12-10:3"]);
  });
  it("이미 보낸 구간은 빼고, 마감일이 바뀌면 다시", () => {
    expect(kinds(ev(), [{ itemKey: "apply:o1", date: "2026-12-10", bucket: 3 }])).toEqual([]);
    expect(kinds(ev({ options: [opt({ applyEnd: kst("2026-12-09") })] }), [{ itemKey: "apply:o1", date: "2026-12-10", bucket: 3 }])).toEqual(["apply:apply:o1:2026-12-09:3"]);
  });
  it("고른 방식이 있으면 그 방식만", () => {
    const e = ev({ options: [opt(), opt({ id: "o2", label: "부스", applyEnd: kst("2026-12-08"), selected: true })] });
    expect(kinds(e)).toEqual(["apply:apply:o2:2026-12-08:1"]);
  });
  it("신청 완료·안 감·다녀옴은 신청 마감을 알리지 않는다", () => {
    for (const status of ["registered", "skipped", "attended"] as const) expect(kinds(ev({ status }))).toEqual([]);
  });
  it("행사 전날, 놓쳤으면 당일 (같은 기록이라 한 번만)", () => {
    const e = ev({ status: "registered", startDate: kst("2026-12-08") });
    expect(kinds(e)).toEqual(["eve:eve:2026-12-08:0"]);
    expect(kinds(e, [], new Date("2026-12-08T00:07:00Z"))).toEqual(["eve:eve:2026-12-08:0"]);
    expect(kinds(e, [{ itemKey: "eve", date: "2026-12-08", bucket: 0 }], new Date("2026-12-08T00:07:00Z"))).toEqual([]);
  });
  it("검토 전 행사는 전날·끝난 뒤를 알리지 않는다", () => {
    expect(kinds(ev({ startDate: kst("2026-12-08"), options: [] }))).toEqual([]);
    expect(kinds(ev({ startDate: kst("2026-12-05"), options: [] }))).toEqual([]);
  });
  it("끝난 뒤: 마지막 날 다음 날부터 3일까지, 그 뒤엔 없음", () => {
    const e = ev({ status: "going", startDate: kst("2026-12-03"), endDate: kst("2026-12-05"), options: [] });
    expect(kinds(e)).toEqual(["after:after:2026-12-05:0"]);
    expect(kinds(e, [], new Date("2026-12-09T00:07:00Z"))).toEqual([]);
    expect(kinds(e, [], new Date("2026-12-05T00:07:00Z"))).toEqual([]); // 마지막 날 당일은 아직
  });
  it("날짜를 모르면 아무것도 알리지 않는다", () => {
    expect(kinds(ev({ status: "going", startDate: null, options: [opt({ applyEnd: null })] }))).toEqual([]);
  });
});

describe("문구", () => {
  const mentions = () => ["<@U111>", "*지수*"];
  it("검토 전은 멘션 없이 '갈지 정해 주세요', 갈 예정은 갈 사람 멘션", () => {
    const due = [
      ...eventAlertsDue(ev({ options: [opt({ applyUrl: "https://forms.example/1" })] }), [], NOW),
      ...eventAlertsDue(ev({ id: "e2", title: "IR 피칭데이", status: "going", options: [opt({ id: "o9", label: "발표", applyEnd: kst("2026-12-07") })] }), [], NOW),
    ];
    expect(eventAlertText(due, mentions, "https://kairos.test")).toBe(
      [
        "*챙길 행사 2건*",
        "• <https://kairos.test/events/e2|IR 피칭데이> 발표 신청 마감 *오늘 마감* · <@U111> *지수* 신청했으면 ‘신청 완료’로 바꿔 주세요",
        "• <https://kairos.test/events/e1|부산 스타트업 데모데이> 참관 신청 마감 *D-3* (12.10) · 갈지 정해 주세요 · <https://forms.example/1|신청하기>",
      ].join("\n"),
    );
  });
  it("전날: 일시 원문·장소·멘션·행사 페이지", () => {
    const due = eventAlertsDue(ev({ status: "registered", startDate: kst("2026-12-08"), dateText: "12.08(화) 14:00-18:00", venue: "벡스코 제1전시장", options: [] }), [], NOW);
    expect(eventAlertText(due, mentions, null)).toBe(
      "*챙길 행사 1건*\n• <https://example.kr/ev|부산 스타트업 데모데이> *내일*이에요 — 12.08(화) 14:00-18:00 · 벡스코 제1전시장 · <@U111> *지수* · <https://example.kr/ev|행사 페이지>",
    );
  });
  it("끝난 뒤, 갈 사람이 없으면 멘션 없이", () => {
    const due = eventAlertsDue(ev({ status: "going", startDate: kst("2026-12-05"), options: [] }), [], NOW);
    expect(eventAlertText(due, () => [], "https://kairos.test")).toBe(
      "*챙길 행사 1건*\n• <https://kairos.test/events/e1|부산 스타트업 데모데이> 끝났어요 — 다녀왔는지 표시하고 기록을 남겨 주세요",
    );
  });
  it("보낼 게 없으면 빈 문자열", () => {
    expect(eventAlertText([], mentions, null)).toBe("");
  });
});

describe("다이제스트 '갈 만한 행사'", () => {
  it("이번 주·다음 주 일요일까지", () => {
    // 월요일: 오늘(0) ~ 다음 주 일요일(13)
    expect([0, 13, 14, -1].map((d) => inDigestWeeks(d, NOW))).toEqual([true, true, false, false]);
    // 일요일: 오늘 ~ 다음 주 일요일(7)
    const sunday = new Date("2026-12-06T00:00:00Z");
    expect([7, 8].map((d) => inDigestWeeks(d, sunday))).toEqual([true, false]);
  });
  it("묶음 문구, 행사가 없으면 줄이 없다", () => {
    const lines = digestEventLines([{ id: "e1", title: "데모데이", url: null, applyEnd: kst("2026-12-10"), daysLeft: 3 }, { id: "e2", title: "IR", url: "https://x.kr", applyEnd: kst("2026-12-07"), daysLeft: 0 }], null);
    expect(lines).toEqual(["*신청 마감이 다가오는 검토 전 행사 2개*", "• 데모데이 — 12.10 신청 마감 (D-3)", "• <https://x.kr|IR> — 12.07 신청 마감 (오늘 마감)"]);
    expect(digestEventLines([], null)).toEqual([]);
  });
  it("다이제스트 끝(전체 보기 앞)에 붙는다", () => {
    const text = digestText([], NOW, "https://kairos.test", [], digestEventLines([{ id: "e1", title: "데모데이", url: null, applyEnd: kst("2026-12-10"), daysLeft: 3 }], "https://kairos.test"));
    expect(text).toBe(
      ["*이번 주에 챙길 공고가 없어요*", "*신청 마감이 다가오는 검토 전 행사 1개*", "• <https://kairos.test/events/e1|데모데이> — 12.10 신청 마감 (D-3)", "전체 보기: <https://kairos.test|kairos.test>"].join("\n"),
    );
  });
});

describe("추천 표시", () => {
  it("검토 전 신청 마감 줄과 다이제스트에 추천 단계", () => {
    const due = eventAlertsDue(ev({ fitLevel: "good" }), [], NOW);
    expect(eventAlertText(due, () => [], null)).toContain("갈지 정해 주세요 (추천: 가 볼 만해요)");
    expect(digestEventLines([{ id: "e1", title: "데모데이", url: null, applyEnd: kst("2026-12-10"), daysLeft: 3, fitLevel: "maybe" }], null)[1]).toBe("• 데모데이 — 12.10 신청 마감 (D-3) · 살펴볼 만해요");
  });
});
