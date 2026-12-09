import { describe, expect, it } from "vitest";
import { reviewSteps, roundOutcome } from "./reviewSteps";

const req = (status: string, verdict: "approved" | "changes" | null = null) => ({ status, verdict });
const docs = { ready: 0, total: 0 };

describe("reviewSteps", () => {
  it("차수가 없으면 초안 작성이 지금이고 리뷰는 요청 전", () => {
    const s = reviewSteps({ status: "drafting", rounds: [], latestDraftId: "d1", myTurn: false, docs });
    expect(s.map((x) => [x.label, x.state])).toEqual([
      ["초안 작성", "current"],
      ["리뷰", "todo"],
      ["제출 준비", "todo"],
      ["제출", "todo"],
    ]);
  });

  it("차수마다 한 칸, 지난 차수는 끝난 결과, 마지막 차수는 지금", () => {
    const s = reviewSteps({
      status: "review",
      rounds: [
        { number: 1, draftId: "d1", requests: [req("done", "changes"), req("done", "approved")] },
        { number: 2, draftId: "d2", requests: [req("done", "approved"), req("open")] },
      ],
      latestDraftId: "d2",
      myTurn: true,
      docs: { ready: 3, total: 4 },
    });
    expect(s.map((x) => x.label)).toEqual(["초안 작성", "1차 리뷰", "2차 리뷰", "제출 준비", "제출"]);
    expect(s[1]).toMatchObject({ state: "done", sub: "수정 요청으로 끝남" });
    expect(s[2]).toMatchObject({ state: "current", sub: "지금 · 내 차례" });
    expect(s[3]).toMatchObject({ state: "todo", sub: "대기 · 서류 3/4" });
  });

  it("승인만 있으면 제출 준비가 지금", () => {
    const s = reviewSteps({ status: "review", rounds: [{ number: 1, draftId: "d1", requests: [req("done", "approved")] }], latestDraftId: "d1", myTurn: false, docs });
    expect(s[1].state).toBe("done");
    expect(s[2]).toMatchObject({ label: "제출 준비", state: "current" });
  });

  it("제출한 뒤에는 모두 끝남, 리뷰 없이 냈으면 그렇게 적는다", () => {
    const s = reviewSteps({ status: "submitted", rounds: [], latestDraftId: "d1", myTurn: false, docs });
    expect(s.every((x) => x.state === "done")).toBe(true);
    expect(s[1].sub).toBe("리뷰 없이 제출");
  });

  it("리뷰 중인데 차수가 없으면 리뷰 칸이 지금", () => {
    const s = reviewSteps({ status: "review", rounds: [], latestDraftId: "d1", myTurn: false, docs });
    expect(s[1]).toMatchObject({ state: "current", sub: "리뷰어를 정해 주세요" });
  });

  it("취소만 있는 차수는 답 없이 끝남", () => {
    expect(roundOutcome({ draftId: "d", requests: [req("canceled")] })).toBe("답 없이 끝남");
  });
});
