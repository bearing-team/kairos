import { describe, expect, it } from "vitest";
import { cleanEventScore, eventFitHash } from "./fit";
import { eventScoreUserMessage, type EventScoreInput } from "@/server/prompts/event-score.v1";

const kst = (ymd: string) => new Date(`${ymd}T00:00:00+09:00`);
const input: EventScoreInput = {
  title: "부산 스타트업 데모데이",
  organizer: "부산창조경제혁신센터",
  startDate: kst("2026-12-16"),
  endDate: null,
  dateText: "12.16(수) 13:00",
  venue: "벡스코",
  region: "부산",
  target: "7년 이내 창업기업",
  summary: "투자자 앞 IR",
  options: [
    { kind: "visit", label: "참관", applyEnd: kst("2026-12-10"), applyText: null, note: null },
    { kind: "pitch", label: "IR 발표", applyEnd: null, applyText: "선착순", note: "10개사" },
  ],
};

describe("행사 추천 출력 정리", () => {
  it("개수·길이를 자르고 목록에 없는 방식은 버린다", () => {
    const out = cleanEventScore({ fit: "good", option: "부스", reasons: [" 부산 창업기업 대상 ", "", "투자자 참석", "셋째"], checks: ["a", "b", "c", "d"] }, ["참관", "IR 발표"]);
    expect(out).toEqual({ fit: "good", option: null, reasons: ["부산 창업기업 대상", "투자자 참석"], checks: ["a", "b", "c"] });
    expect(cleanEventScore({ fit: "maybe", option: " IR 발표 ", reasons: [], checks: [] }, ["참관", "IR 발표"]).option).toBe("IR 발표");
  });
});

describe("다시 추천할지 (해시)", () => {
  it("내용이 같으면 같고, 바뀌면 다르다", () => {
    expect(eventFitHash(input)).toBe(eventFitHash({ ...input, options: input.options.map((o) => ({ ...o })) }));
    expect(eventFitHash({ ...input, target: "예비창업자" })).not.toBe(eventFitHash(input));
    expect(eventFitHash({ ...input, options: [input.options[0]] })).not.toBe(eventFitHash(input));
  });
});

describe("프롬프트 사용자 메시지", () => {
  it("행사·참가 방식·규칙 메모를 넣는다", () => {
    const msg = eventScoreUserMessage(input, ["서울에서 열려요 (부산에서 멀어요)"], new Date("2026-12-03T00:00:00Z"));
    expect(msg).toContain("오늘(KST): 2026-12-03");
    expect(msg).toContain("- 참가 대상: 7년 이내 창업기업");
    expect(msg).toContain("- 참관 (참관) · 신청 마감 2026-12-10");
    expect(msg).toContain("- IR 발표 (발표) · 신청: 선착순 · 10개사");
    expect(msg).toContain("<rule_notes>\n- 서울에서 열려요 (부산에서 멀어요)\n</rule_notes>");
    expect(eventScoreUserMessage({ ...input, options: [], summary: null }, [], new Date())).toContain("(참가 방식 정보 없음)");
  });
});
