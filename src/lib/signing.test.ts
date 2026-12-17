import { describe, expect, it } from "vitest";
import { canUseMark, checkDocFile, displaySize, displayToUser, planPlacements, pngSize, rectProblem, signProblem, summarizeUses, toPdfPlacement, type MarkRef, type PlacementRow } from "./signing";

const box = { x: 10, y: 20, width: 600, height: 800 };

describe("displayToUser", () => {
  it("회전 없음: 왼쪽 위 → 크롭 상자 왼쪽 위", () => {
    expect(displayToUser(0, 0, box, 0)).toEqual({ x: 10, y: 820 });
    expect(displayToUser(600, 800, box, 0)).toEqual({ x: 610, y: 20 });
  });
  it("90도(시계): 화면 왼쪽 위 = 원래 왼쪽 아래", () => {
    expect(displaySize(box, 90)).toEqual({ width: 800, height: 600 });
    expect(displayToUser(0, 0, box, 90)).toEqual({ x: 10, y: 20 });
    expect(displayToUser(800, 0, box, 90)).toEqual({ x: 10, y: 820 });
    expect(displayToUser(0, 600, box, 90)).toEqual({ x: 610, y: 20 });
  });
  it("180도: 화면 왼쪽 위 = 원래 오른쪽 아래", () => {
    expect(displayToUser(0, 0, box, 180)).toEqual({ x: 610, y: 20 });
    expect(displayToUser(600, 800, box, 180)).toEqual({ x: 10, y: 820 });
  });
  it("270도(-90도도 같음): 화면 왼쪽 위 = 원래 오른쪽 위", () => {
    expect(displayToUser(0, 0, box, 270)).toEqual({ x: 610, y: 820 });
    expect(displayToUser(0, 0, box, -90)).toEqual({ x: 610, y: 820 });
    expect(displayToUser(800, 600, box, 270)).toEqual({ x: 10, y: 20 });
  });
});

describe("toPdfPlacement", () => {
  it("회전 없음: 왼쪽 아래 모서리가 기준점", () => {
    expect(toPdfPlacement({ x: 0.5, y: 0.25, w: 0.1, h: 0.05 }, box, 0)).toEqual({ x: 310, y: 580, width: 60, height: 40, rotate: 0 });
  });
  it("90도: 이미지 가로가 PDF 위쪽(+y)으로 간다", () => {
    // 화면 800x600에서 (x 0.5, y 0.5, w 0.1, h 0.1) → 화면 pt (400,300) 크기 80x60
    const p = toPdfPlacement({ x: 0.5, y: 0.5, w: 0.1, h: 0.1 }, box, 90);
    expect(p).toEqual({ x: 10 + 360, y: 20 + 400, width: 80, height: 60, rotate: 90 });
  });
});

describe("rectProblem", () => {
  it("페이지 밖·없는 페이지·너무 작음", () => {
    expect(rectProblem({ page: 1, x: 0.9, y: 0, w: 0.2, h: 0.1 }, 1)).toBe("페이지 밖으로 나갔어요");
    expect(rectProblem({ page: 2, x: 0, y: 0, w: 0.2, h: 0.1 }, 1)).toBe("없는 페이지예요");
    expect(rectProblem({ page: 1, x: 0, y: 0, w: 0.001, h: 0.1 }, 1)).toBe("너무 작아요");
    expect(rectProblem({ page: 1, x: 0, y: 0, w: 1, h: 1 }, 1)).toBeNull();
  });
});

const me = "u1";
const marks = new Map<string, MarkRef>([
  ["mySig", { id: "mySig", kind: "signature", ownerId: me, retiredAt: null }],
  ["otherSig", { id: "otherSig", kind: "signature", ownerId: "u2", retiredAt: null }],
  ["seal", { id: "seal", kind: "corp_seal", ownerId: null, retiredAt: null }],
  ["oldSeal", { id: "oldSeal", kind: "corp_seal", ownerId: null, retiredAt: new Date() }],
]);
const row = (id: string, markId: string, x = 0.1): PlacementRow => ({ id, markId, page: 1, x, y: 0.1, w: 0.1, h: 0.1, placedById: null });

describe("canUseMark", () => {
  it("내 개인 표지와 지금 법인 도장만", () => {
    expect(canUseMark(marks.get("mySig")!, me)).toBe(true);
    expect(canUseMark(marks.get("otherSig")!, me)).toBe(false);
    expect(canUseMark(marks.get("seal")!, me)).toBe(true);
    expect(canUseMark(marks.get("oldSeal")!, me)).toBe(false);
  });
});

describe("planPlacements", () => {
  it("새로 놓기·옮기기·빼기", () => {
    const r = planPlacements([row("a", "mySig"), row("b", "seal")], [{ id: "a", markId: "mySig", page: 1, x: 0.3, y: 0.1, w: 0.1, h: 0.1 }, { markId: "seal", page: 1, x: 0.5, y: 0.5, w: 0.1, h: 0.1 }], marks, me, 1);
    expect(r).toEqual({ ok: true, keep: [], update: [{ id: "a", page: 1, x: 0.3, y: 0.1, w: 0.1, h: 0.1 }], create: [{ markId: "seal", page: 1, x: 0.5, y: 0.5, w: 0.1, h: 0.1 }], remove: ["b"] });
  });
  it("남의 서명은 그대로 두면 남고, 빠져 와도 남는다", () => {
    const r = planPlacements([row("o", "otherSig")], [], marks, me, 1);
    expect(r).toMatchObject({ ok: true, keep: ["o"], remove: [] });
    const same = planPlacements([row("o", "otherSig")], [{ ...row("o", "otherSig") }], marks, me, 1);
    expect(same).toMatchObject({ ok: true, keep: ["o"] });
  });
  it("남의 서명을 옮기거나 새로 놓으면 거절", () => {
    expect(planPlacements([row("o", "otherSig")], [{ ...row("o", "otherSig", 0.5) }], marks, me, 1)).toEqual({ ok: false, message: "다른 사람의 서명·도장은 옮길 수 없어요" });
    expect(planPlacements([], [{ markId: "otherSig", page: 1, x: 0, y: 0, w: 0.1, h: 0.1 }], marks, me, 1)).toMatchObject({ ok: false });
    expect(planPlacements([], [{ markId: "oldSeal", page: 1, x: 0, y: 0, w: 0.1, h: 0.1 }], marks, me, 1)).toMatchObject({ ok: false });
  });
  it("모르는 id는 새로고침 안내", () => {
    expect(planPlacements([], [{ id: "zz", markId: "seal", page: 1, x: 0, y: 0, w: 0.1, h: 0.1 }], marks, me, 1)).toMatchObject({ ok: false });
  });
});

describe("signProblem·summarizeUses", () => {
  it("비었거나 이전 도장이면 막는다", () => {
    expect(signProblem([], marks)).not.toBeNull();
    expect(signProblem([{ markId: "oldSeal" }], marks)).not.toBeNull();
    expect(signProblem([{ markId: "seal" }], marks)).toBeNull();
  });
  it("표지마다 쪽·개수", () => {
    expect(summarizeUses([{ markId: "seal", page: 3 }, { markId: "seal", page: 1 }, { markId: "seal", page: 3 }, { markId: "mySig", page: 2 }])).toEqual([
      { markId: "seal", pages: [1, 3], count: 3 },
      { markId: "mySig", pages: [2], count: 1 },
    ]);
  });
});

describe("파일 확인", () => {
  it("PDF만, HWP는 변환 안내", () => {
    expect(checkDocFile("a.pdf", 10)).toBeNull();
    expect(checkDocFile("a.hwp", 10)).toContain("PDF로 저장");
    expect(checkDocFile("a.pdf", 31 * 1024 * 1024)).toContain("30MB");
  });
  it("PNG 크기 읽기", () => {
    const png = new Uint8Array(33);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 1, 0, 0, 0, 0, 200]);
    expect(pngSize(png)).toEqual({ width: 256, height: 200 });
    expect(pngSize(new Uint8Array(40))).toBeNull();
  });
});
