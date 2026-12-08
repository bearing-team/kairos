import { describe, expect, it } from "vitest";
import { failingLine, isNewsItem, listHref, safeListHref, sourceHealth, triageKey, type SourceProbe } from "./announcementList";

const now = new Date("2026-12-02T00:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
const probe = (p: Partial<SourceProbe>): SourceProbe => ({ label: "게시판", active: true, lastAt: hoursAgo(1), lastError: null, ...p });

describe("isNewsItem", () => {
  it("뉴스레터의 뉴스·투자·기타만 소식", () => {
    expect(isNewsItem({ source: "newsletter", category: "투자" })).toBe(true);
    expect(isNewsItem({ source: "newsletter", category: "뉴스" })).toBe(true);
    expect(isNewsItem({ source: "newsletter", category: "지원사업" })).toBe(false);
    expect(isNewsItem({ source: "newsletter", category: "행사" })).toBe(true);
    expect(isNewsItem({ source: "newsletter", category: null })).toBe(false);
    expect(isNewsItem({ source: "board", category: "투자" })).toBe(false);
  });
});

describe("sourceHealth", () => {
  it("문제 없으면 조용하다", () => {
    const h = sourceHealth([probe({})], [hoursAgo(2)], now);
    expect(h).toMatchObject({ failing: [], stale: false, none: false });
  });

  it("켜 둔 소스의 마지막 실행 실패만 알린다", () => {
    const h = sourceHealth(
      [probe({ label: "A", lastError: "키 오류" }), probe({ label: "B", active: false, lastError: "꺼 둠" }), probe({ label: "C" })],
      [hoursAgo(2)],
      now,
    );
    expect(h.failing).toEqual([{ label: "A", error: "키 오류" }]);
  });

  it("마지막 성공이 36시간 넘으면 오래됨", () => {
    expect(sourceHealth([probe({})], [hoursAgo(35)], now).stale).toBe(false);
    expect(sourceHealth([probe({})], [hoursAgo(37), null], now).stale).toBe(true);
    expect(sourceHealth([probe({})], [null], now).stale).toBe(true);
  });

  it("켜 둔 소스가 없으면 오래됨이 아니라 없음", () => {
    const h = sourceHealth([probe({ active: false })], [null], now);
    expect(h).toMatchObject({ stale: false, none: true });
  });

  it("마지막 성공은 가장 최근 것", () => {
    expect(sourceHealth([probe({})], [hoursAgo(5), hoursAgo(1), null], now).lastSuccessAt).toEqual(hoursAgo(1));
  });
});

describe("failingLine", () => {
  it("같은 오류면 한 번만 붙인다", () => {
    expect(failingLine([{ label: "부산TP", error: "키가 올바르지 않아요" }, { label: "부산정보", error: "키가 올바르지 않아요" }])).toBe(
      "부산TP, 부산정보에서 공고를 가져오지 못했어요 · 키가 올바르지 않아요",
    );
  });
  it("세 곳 넘으면 외 N곳, 오류가 다르면 이름만", () => {
    expect(failingLine([{ label: "A", error: "x" }, { label: "B", error: "y" }, { label: "C", error: "x" }])).toBe("A 외 2곳에서 공고를 가져오지 못했어요");
  });
  it("없으면 null", () => {
    expect(failingLine([])).toBeNull();
  });
});

describe("listHref", () => {
  it("빈 값은 빼고 정해진 순서로", () => {
    expect(listHref({ status: "unsorted", q: " AI ", page: "" })).toBe("/announcements?q=AI&status=unsorted");
    expect(listHref({})).toBe("/announcements");
  });
  it("patch로 덮고 undefined는 지운다", () => {
    expect(listHref({ source: "board", from: "b1", page: "3" }, { from: undefined, page: undefined })).toBe("/announcements?source=board");
  });
  it("모르는 키는 넣지 않는다", () => {
    expect(listHref({ q: "x", evil: "1" } as never)).toBe("/announcements?q=x");
  });
});

describe("safeListHref", () => {
  it("공고 목록 주소만 받는다", () => {
    expect(safeListHref("/announcements?status=unsorted&page=2")).toBe("/announcements?status=unsorted&page=2");
    expect(safeListHref("/announcements")).toBe("/announcements");
    expect(safeListHref("https://evil.example/announcements")).toBe("/announcements");
    expect(safeListHref("//evil.example")).toBe("/announcements");
    expect(safeListHref("/announcements/abc")).toBe("/announcements");
    expect(safeListHref(null)).toBe("/announcements");
  });
});

describe("triageKey", () => {
  it("메뉴가 닫혀 있으면 I·X·S·→", () => {
    expect(triageKey("i", false, 5)).toEqual({ kind: "interested" });
    expect(triageKey("X", false, 5)).toEqual({ kind: "menu" });
    expect(triageKey("s", false, 5)).toEqual({ kind: "skip" });
    expect(triageKey("ArrowRight", false, 5)).toEqual({ kind: "skip" });
    expect(triageKey("1", false, 5)).toBeNull();
    expect(triageKey("Escape", false, 5)).toBeNull();
  });
  it("한글 자판이면 code로", () => {
    expect(triageKey("ㅑ", false, 5, "KeyI")).toEqual({ kind: "interested" });
    expect(triageKey("ㅌ", false, 5, "KeyX")).toEqual({ kind: "menu" });
  });
  it("메뉴가 열려 있으면 숫자 사유와 Esc만", () => {
    expect(triageKey("2", true, 5, "Digit2")).toEqual({ kind: "reason", index: 1 });
    expect(triageKey("6", true, 5)).toBeNull();
    expect(triageKey("Escape", true, 5, "Escape")).toEqual({ kind: "close" });
    expect(triageKey("i", true, 5)).toBeNull();
  });
});
