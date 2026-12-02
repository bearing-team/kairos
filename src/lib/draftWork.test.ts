import { describe, expect, it } from "vitest";
import { aiErrorText, draftWork, isMyTurn, needsWriting, reviewAge, STALE_MS } from "./draftWork";

describe("needsWriting", () => {
  it("비어 있거나 내용 없이 실패한 섹션만", () => {
    expect(needsWriting({ status: "empty", content: "" })).toBe(true);
    expect(needsWriting({ status: "failed", content: "  " })).toBe(true);
    expect(needsWriting({ status: "failed", content: "사람이 쓴 글" })).toBe(false);
    expect(needsWriting({ status: "done", content: "" })).toBe(false);
    expect(needsWriting({ status: "generating", content: "" })).toBe(false);
  });
});

describe("draftWork", () => {
  const now = new Date("2026-12-02T05:00:00Z");
  it("준비·쓰는 중은 working, 오래 멈추면 failed", () => {
    expect(draftWork({ status: "preparing", updatedAt: new Date(now.getTime() - 60_000) }, now)).toBe("working");
    expect(draftWork({ status: "generating", updatedAt: new Date(now.getTime() - STALE_MS - 1) }, now)).toBe("failed");
    expect(draftWork({ status: "failed", updatedAt: now }, now)).toBe("failed");
    expect(draftWork({ status: "ready", updatedAt: now }, now)).toBeNull();
    expect(draftWork(null, now)).toBeNull();
  });
});

describe("aiErrorText", () => {
  it("원인 대신 할 일을 알려 준다", () => {
    expect(aiErrorText({ kind: "rate" })).toContain("1~2분 뒤");
    expect(aiErrorText({ kind: "auth" })).toContain("연결 키");
    expect(aiErrorText({ kind: "api", status: 500 })).toContain("잠시 뒤");
    expect(aiErrorText({ kind: "api" })).toContain("잠시 뒤");
    expect(aiErrorText({ kind: "api", status: 400 })).toContain("(400)");
    expect(aiErrorText({ kind: "other", message: "응답이 잘렸어요" })).toBe("응답이 잘렸어요");
  });
});

describe("reviewAge", () => {
  // 2026-12-02 14:00 KST
  const now = new Date("2026-12-02T05:00:00Z");
  const kst = (ymd: string) => new Date(`${ymd}T00:00:00+09:00`);
  it("요청한 날은 오늘, 그 뒤로 N일째 (KST 달력)", () => {
    expect(reviewAge({ requestedAt: new Date("2026-12-02T01:00:00Z"), dueAt: null, waiting: true }, now).text).toBe("오늘 요청");
    // 12-01 23:30 KST = 12-01 14:30Z → 어제
    expect(reviewAge({ requestedAt: new Date("2026-12-01T14:30:00Z"), dueAt: null, waiting: true }, now).text).toBe("요청 2일째");
  });
  it("기다리는 중일 때만 기한을 본다", () => {
    expect(reviewAge({ requestedAt: kst("2026-11-28"), dueAt: kst("2026-12-01"), waiting: true }, now)).toEqual({ text: "요청 5일째 · 기한 지남", overdue: true });
    expect(reviewAge({ requestedAt: kst("2026-11-28"), dueAt: kst("2026-12-02"), waiting: true }, now)).toEqual({ text: "요청 5일째 · 오늘 기한", overdue: false });
    expect(reviewAge({ requestedAt: kst("2026-11-28"), dueAt: kst("2026-12-01"), waiting: false }, now)).toEqual({ text: "요청 5일째", overdue: false });
  });
});

describe("isMyTurn", () => {
  it("지금 차례인 사람에 내가 있으면", () => {
    expect(isMyTurn({ people: [{ id: "a" }, { id: "b" }] }, "b")).toBe(true);
    expect(isMyTurn({ people: [] }, "b")).toBe(false);
  });
});
