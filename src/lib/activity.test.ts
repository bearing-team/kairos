import { describe, expect, it } from "vitest";
import { draftText, handoffCancelNote, isHandoffCancel, requestEventText, roundText, sortActivity, statusText, suggestionText, type ActivityItem } from "./activity";

describe("진행 기록 문구", () => {
  it("상태 변경은 이전 → 다음, 조사를 맞춘다", () => {
    expect(statusText("interested", "drafting")).toBe("관심 → 초안 작성 중으로 바꿈");
    expect(statusText("review", "submitted")).toBe("리뷰 중 → 제출 완료로 바꿈");
    expect(statusText(null, "new")).toBe("새 공고 상태로 시작");
  });

  it("초안·차수·제안", () => {
    expect(draftText(2)).toBe("초안 v2 만듦");
    expect(roundText(1, ["B", "C"])).toBe("1차 리뷰 요청 · 리뷰어 B, C");
    expect(roundText(2, ["B", "C", "D", "E"])).toBe("2차 리뷰 요청 · 리뷰어 B, C 외 2명");
    expect(roundText(3, [])).toBe("3차 리뷰 요청");
    expect(suggestionText("소속부서")).toBe("‘소속부서’ 수정 제안 적용");
  });

  it("리뷰 기록은 차수로, 자동 취소를 구분한다", () => {
    const base = { kind: "review" as const, round: 2, to: "B", section: null };
    expect(requestEventText({ ...base, action: "approved", auto: false })).toBe("2차 리뷰 승인");
    expect(requestEventText({ ...base, action: "changes", auto: false })).toBe("2차 리뷰 수정 요청");
    expect(requestEventText({ ...base, action: "canceled", auto: true })).toBe("B님의 2차 리뷰 자동 취소");
    expect(requestEventText({ ...base, action: "sent", auto: false })).toBe("B님에게 2차 리뷰 요청");
    expect(requestEventText({ ...base, action: "sent", auto: false, handoff: true })).toBe("2차 리뷰를 B님에게 넘김");
  });

  it("넘긴 사람의 취소 기록을 알아본다", () => {
    expect(handoffCancelNote("행사 QA", "출장")).toBe("행사 QA님에게 넘김 · 출장");
    expect(isHandoffCancel("canceled", handoffCancelNote("B", null))).toBe(true);
    expect(isHandoffCancel("canceled", "새 리뷰를 요청해 취소")).toBe(false);
    expect(isHandoffCancel("declined", handoffCancelNote("B", null))).toBe(false);
  });

  it("도움 요청은 종류와 섹션을 쓴다", () => {
    const base = { kind: "supplement" as const, round: null, to: "C", auto: false };
    expect(requestEventText({ ...base, action: "sent", section: "시장 규모" })).toBe("C님에게 ‘시장 규모’ 보강 요청");
    expect(requestEventText({ ...base, action: "done", section: null })).toBe("C님이 보강 요청 완료");
    expect(requestEventText({ ...base, action: "reopened", section: null })).toBe("C님의 보강 요청 다시 엶");
  });

  it("최근 것부터, 같은 시각은 순서를 고정한다", () => {
    const at = (iso: string, id: string): ActivityItem => ({ id, at: new Date(iso), who: null, text: id, note: null, tone: "status" });
    const out = sortActivity([at("2026-12-01T00:00:00Z", "a"), at("2026-12-02T00:00:00Z", "b"), at("2026-12-01T00:00:00Z", "c")]);
    expect(out.map((x) => x.id)).toEqual(["b", "c", "a"]);
  });
});
