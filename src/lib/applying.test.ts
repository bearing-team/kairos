import { describe, expect, it } from "vitest";
import { applyingHeadline, preSubmitLine, prepProgress, shortTitle } from "./applying";

const d = (s: string) => new Date(s.includes("T") ? `${s}+09:00` : `${s}T00:00:00+09:00`);

describe("prepProgress", () => {
  it("해당 없음은 세지 않는다", () => {
    expect(prepProgress([{ status: "ready" }, { status: "missing" }, { status: "na" }])).toEqual({ ready: 1, total: 2 });
  });
});

describe("preSubmitLine", () => {
  it("직접 신청은 준비할 것", () => {
    expect(preSubmitLine("applying", [{ status: "ready" }, { status: "missing" }], null)).toEqual({ text: "준비할 것 2개 중 1개", ratio: 0.5 });
    expect(preSubmitLine("applying", [], null).ratio).toBeNull();
  });
  it("초안은 섹션과 확인 필요", () => {
    expect(preSubmitLine("drafting", [], { done: 4, total: 6, checks: 3 }).text).toBe("섹션 6개 중 4개 작성 · 확인 필요 3곳");
    expect(preSubmitLine("review", [], { done: 6, total: 6, checks: 0 }).text).toBe("리뷰 중 · 섹션 6개 중 6개 작성");
    expect(preSubmitLine("drafting", [], null).text).toBe("초안을 만드는 중");
  });
});

describe("applyingHeadline", () => {
  const now = d("2026-12-09T10:00:00");
  it("사흘 안에 마감하는 것 중 가장 가까운 것", () => {
    const rows = [
      {
        title: "다른 사업 모집 공고",
        applyStart: null,
        applyEnd: d("2026-12-12"),
      },
      {
        title: "2026년 3차 포텐셜 씨드(Potential Seed) 경작형 프로그램 참여기업 모집 공고",
        applyStart: d("2026-11-23"),
        applyEnd: d("2026-12-11"),
      },
    ];
    expect(applyingHeadline(rows, now)).toBe("포텐셜 씨드 경작형 마감이 이틀 남았어요");
  });
  it("오늘 마감", () => {
    expect(applyingHeadline([{ title: "A사업", applyStart: null, applyEnd: d("2026-12-09") }], now)).toBe("A사업 오늘 마감이에요");
  });
  it("멀거나 날짜가 없으면 없음", () => {
    expect(
      applyingHeadline(
        [
          { title: "A", applyStart: null, applyEnd: d("2026-12-20") },
          { title: "B", applyStart: null, applyEnd: null },
        ],
        now,
      ),
    ).toBeNull();
  });
});

describe("shortTitle", () => {
  it("남는 게 없으면 원래 제목", () => {
    expect(shortTitle("(공고)")).toBe("(공고)");
    expect(shortTitle("창업도약패키지 모집 공고")).toBe("창업도약패키지");
  });
});
