import { describe, expect, it } from "vitest";
import { attachmentLabel, bucketOf, checkItems, groupInterested, pickedLabel } from "./interested";
import { timeline } from "./dday";

// KST 2026-12-02 10:00
const now = new Date("2026-12-02T01:00:00Z");
const kst = (ymd: string) => new Date(`${ymd}T00:00:00+09:00`);
const item = (id: string, start: string | null, end: string | null, score: number | null) => ({
  id,
  applyStart: start ? kst(start) : null,
  applyEnd: end ? kst(end) : null,
  score,
});

describe("bucketOf", () => {
  it("D-7 이내(오늘 마감 포함)는 이번 주 마감", () => {
    expect(bucketOf(timeline(kst("2026-11-20"), kst("2026-12-02"), now))).toBe("closing");
    expect(bucketOf(timeline(kst("2026-11-20"), kst("2026-12-09"), now))).toBe("closing");
  });
  it("D-8부터·마감일 없음은 접수 중", () => {
    expect(bucketOf(timeline(kst("2026-11-20"), kst("2026-12-10"), now))).toBe("open");
    expect(bucketOf(timeline(null, null, now))).toBe("open");
    expect(bucketOf(timeline(kst("2026-11-20"), null, now))).toBe("open");
  });
  it("시작 전·마감 지남", () => {
    expect(bucketOf(timeline(kst("2026-12-05"), kst("2026-12-20"), now))).toBe("upcoming");
    expect(bucketOf(timeline(kst("2026-11-01"), kst("2026-12-01"), now))).toBe("closed");
  });
});

describe("groupInterested", () => {
  it("묶음마다 정해진 순서로", () => {
    const g = groupInterested(
      [
        item("late-high", "2026-11-01", "2027-01-30", 92),
        item("soon-low", "2026-11-01", "2026-12-05", 70),
        item("sooner", "2026-11-01", "2026-12-03", 60),
        item("mid", "2026-11-01", "2026-12-31", 80),
        item("unscored", "2026-11-01", "2026-12-20", null),
        item("always", null, null, 85),
        item("start-later", "2026-12-20", "2027-01-10", 99),
        item("start-sooner", "2026-12-04", "2027-01-10", 50),
        item("closed-old", "2026-10-01", "2026-11-10", 90),
        item("closed-new", "2026-10-01", "2026-11-30", 40),
      ],
      now,
    );
    expect(g.closing.map((x) => x.id)).toEqual(["sooner", "soon-low"]);
    expect(g.open.map((x) => x.id)).toEqual(["late-high", "always", "mid", "unscored"]);
    expect(g.upcoming.map((x) => x.id)).toEqual(["start-sooner", "start-later"]);
    expect(g.closed.map((x) => x.id)).toEqual(["closed-new", "closed-old"]);
    expect(g.closing[0].t.phase).toBe("open");
  });
});

describe("checkItems", () => {
  it("리스크와 규칙 검사 메모를 합치고 같은 문장은 한 번", () => {
    expect(checkItems(["매출 요건 확인", " 매출 요건 확인 ", 3], ["설립일 미입력"])).toEqual(["매출 요건 확인", "설립일 미입력"]);
    expect(checkItems(null, [])).toEqual([]);
  });
});

describe("attachmentLabel", () => {
  it("첨부 수 + 양식 수", () => {
    expect(attachmentLabel([])).toBe("첨부 없음");
    expect(attachmentLabel(["other", "other"])).toBe("첨부 2개");
    expect(attachmentLabel(["notice", "form", "other"])).toBe("첨부 3개 · 양식 1");
  });
});

describe("pickedLabel", () => {
  it("KST 날짜로 오늘·어제·n일 전", () => {
    expect(pickedLabel(new Date("2026-12-01T15:30:00Z"), "하나", now)).toBe("하나 · 오늘 관심"); // KST 12-02 00:30
    expect(pickedLabel(new Date("2026-12-01T14:30:00Z"), null, now)).toBe("어제 관심");
    expect(pickedLabel(kst("2026-11-28"), null, now)).toBe("4일 전 관심");
  });
});
