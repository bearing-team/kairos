import { describe, expect, it } from "vitest";
import { changedSince, changedSinceAny, defaultReviewDue, draftCounts, parseSeen, phaseLine, reviewPhase, submitFactsText, submitNeedsReason, type RoundLike, type SubmitFacts } from "./review";

const open = { status: "open", verdict: null };
const ok = { status: "done", verdict: "approved" as const };
const fix = { status: "done", verdict: "changes" as const };
const declined = { status: "declined", verdict: null };
const canceled = { status: "canceled", verdict: null };
const phase = (...requests: RoundLike["requests"]) => reviewPhase({ draftId: "d1", requests }, "d1");

describe("리뷰 단계", () => {
  it("차수가 없으면 리뷰어 정하기", () => expect(reviewPhase(null, "d1")).toBe("unassigned"));
  it("새 버전이 있으면 답과 상관없이 다시 리뷰", () => {
    expect(reviewPhase({ draftId: "d1", requests: [open, ok] }, "d2")).toBe("outdated");
    expect(reviewPhase({ draftId: "d1", requests: [ok] }, null)).toBe("outdated");
  });
  it("답하지 않은 사람이 있으면 수정 요청이 있어도 기다린다", () => {
    expect(phase(open, fix)).toBe("waiting");
    expect(phase(open, ok)).toBe("waiting");
  });
  it("모두 답하면 수정 요청이 승인보다 먼저", () => {
    expect(phase(ok, fix)).toBe("fixing");
    expect(phase(fix, canceled)).toBe("fixing");
  });
  it("거절·취소는 빼고, 승인이 하나라도 있으면 제출할 수 있다", () => {
    expect(phase(ok, declined)).toBe("ready");
    expect(phase(ok, canceled)).toBe("ready");
    expect(phase(declined, canceled)).toBe("stalled");
    expect(phase()).toBe("stalled");
  });
  it("결과 없이 끝난 요청은 승인으로 세지 않는다", () => expect(phase({ status: "done", verdict: null })).toBe("stalled"));
});

describe("단계 문장", () => {
  it("누구 차례인지", () => {
    expect(phaseLine("waiting", { pending: ["B"], changes: 0, owner: "A" })).toBe("B님 리뷰 기다리는 중");
    expect(phaseLine("waiting", { pending: ["B", "C", "D"], changes: 1, owner: "A" })).toBe("B님 외 2명 리뷰 기다리는 중 · 수정 요청 1명");
    expect(phaseLine("fixing", { pending: [], changes: 2, owner: "A" })).toBe("수정 요청 2명 · A님 차례");
    expect(phaseLine("ready", { pending: [], changes: 0, owner: "A" })).toBe("제출할 수 있어요");
  });
});

describe("본 내용과 비교", () => {
  it("바뀌거나 새로 생긴 섹션만", () => {
    const seen = [
      { sectionId: "a", content: "1" },
      { sectionId: "b", content: "2" },
    ];
    const now = [
      { id: "a", title: "A", content: "1" },
      { id: "b", title: "B", content: "" },
      { id: "c", title: "C", content: "" },
    ];
    expect(changedSince(seen, now)).toEqual([
      { id: "b", title: "B", before: "2" },
      { id: "c", title: "C", before: "" },
    ]);
  });
  it("여러 사람이 봤으면 합치고, 같은 곳은 먼저 본 내용과 비교한다 (섹션 순서대로)", () => {
    const seen = (a: string, b: string) => [
      { sectionId: "a", content: a },
      { sectionId: "b", content: b },
    ];
    const now = [
      { id: "a", title: "A", content: "3" },
      { id: "b", title: "B", content: "y" },
    ];
    // a는 둘 다 본 뒤 바뀌었고, b는 먼저 본 사람에게만 바뀌었다
    expect(changedSinceAny([seen("1", "x"), seen("2", "y")], now)).toEqual([
      { id: "a", title: "A", before: "1" },
      { id: "b", title: "B", before: "x" },
    ]);
    expect(changedSinceAny([seen("3", "y")], now)).toEqual([]);
    expect(changedSinceAny([], now)).toEqual([]);
  });
  it("저장된 모양이 다르면 쓰지 않는다", () => {
    expect(parseSeen([{ sectionId: "a", content: "1" }])).toHaveLength(1);
    expect(parseSeen([{ sectionId: "a" }])).toBeNull();
    expect(parseSeen(null)).toBeNull();
  });
});

describe("진행·기한", () => {
  it("빈 칸은 확인 필요로 세지 않는다 (done으로 저장돼도 빈 칸)", () => {
    expect(
      draftCounts([
        { content: "베어링(주)", needsCheck: [] },
        { content: " ", needsCheck: ["비어 있어요"] },
        { content: "초안", needsCheck: ["매출", "고객"] },
      ]),
    ).toEqual({ total: 3, filled: 2, empty: 1, checks: 2 });
  });
  it("기한은 마감 2일 전, 지났으면 오늘, 모르면 빈 값 (KST)", () => {
    const end = new Date("2026-12-01T15:00:00Z"); // 12.02 KST 자정
    expect(defaultReviewDue(end, new Date("2026-11-25T00:00:00Z"))).toBe("2026-11-30");
    expect(defaultReviewDue(end, new Date("2026-11-30T14:59:00Z"))).toBe("2026-11-30"); // KST 23:59
    expect(defaultReviewDue(end, new Date("2026-11-30T15:00:00Z"))).toBe("2026-12-01"); // KST 다음 날
    expect(defaultReviewDue(null, new Date())).toBe("");
  });
});

describe("제출", () => {
  const base: SubmitFacts = { status: "review", phase: "ready", round: 2, approved: 1, changes: 0, pending: 0, changedAfter: 0, openComments: 0, empty: 0, checks: 0, docsMissing: 0 };
  it("승인이 끝난 리뷰 중일 때만 사유가 필요 없다", () => {
    expect(submitNeedsReason("review", "ready")).toBe(false);
    expect(submitNeedsReason("applying", "unassigned")).toBe(false);
    for (const p of ["unassigned", "outdated", "waiting", "fixing", "stalled"] as const) expect(submitNeedsReason("review", p)).toBe(true);
    expect(submitNeedsReason("drafting", "ready")).toBe(true); // 되돌리면 예전 승인은 쓰지 않는다
  });
  it("사실을 그대로 적는다", () => {
    expect(submitFactsText({ ...base, changedAfter: 2, checks: 1 })).toBe("2차 리뷰 1명 승인 · 승인 뒤 2곳 수정 · 확인 필요 1곳");
    expect(submitFactsText({ ...base, phase: "waiting", round: 1, changes: 1, pending: 1, approved: 0, empty: 3 })).toBe("1차 리뷰 1명 수정 요청, 1명 답 없음 · 빈 칸 3");
    expect(submitFactsText({ ...base, phase: "outdated" })).toBe("2차 리뷰 1명 승인 · 리뷰한 뒤 새 초안을 만듦");
    expect(submitFactsText({ ...base, status: "drafting" })).toBe("리뷰 없이 제출");
    expect(submitFactsText({ ...base, phase: "unassigned", round: null })).toBe("리뷰 없이 제출");
  });
});
