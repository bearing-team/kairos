import { describe, expect, it } from "vitest";
import { eventRuleNotes, type FitEvent } from "./eventFit";

const busan = { region: "부산", foundedAt: new Date("2024-03-01"), bizType: "corporation" as const };
const ev = (o: Partial<FitEvent> = {}): FitEvent => ({ region: null, venue: null, dateText: null, target: null, title: "행사", ...o });

describe("행사 규칙 메모", () => {
  it("지역을 둘 다 알고 멀 때만", () => {
    expect(eventRuleNotes(busan, ev({ region: "서울특별시" }))).toEqual(["서울에서 열려요 (부산에서 멀어요)"]);
    expect(eventRuleNotes(busan, ev({ region: "부산" }))).toEqual([]);
    expect(eventRuleNotes(busan, ev({ region: "경상남도" }))).toEqual([]); // 붙어 있는 곳
    expect(eventRuleNotes(busan, ev({ region: null }))).toEqual([]);
    expect(eventRuleNotes({ ...busan, region: null }, ev({ region: "서울" }))).toEqual([]);
  });
  it("온라인 행사는 지역을 보지 않는다", () => {
    expect(eventRuleNotes(busan, ev({ region: "서울", venue: "온라인 (Zoom)" }))).toEqual([]);
  });
  it("예비창업자만 대상이고 우리는 창업했을 때", () => {
    expect(eventRuleNotes(busan, ev({ target: "예비창업자" }))).toEqual(["예비창업자 대상이에요 (우리는 이미 창업했어요)"]);
    expect(eventRuleNotes(busan, ev({ target: "예비창업자 및 7년 이내 창업기업" }))).toEqual([]);
    expect(eventRuleNotes(busan, ev({ target: "스타트업 대표, 예비창업자" }))).toEqual([]);
    expect(eventRuleNotes({ region: "부산", foundedAt: null, bizType: null }, ev({ target: "예비창업자" }))).toEqual([]); // 창업했는지 모름
  });
});
