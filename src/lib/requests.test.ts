import { describe, expect, it } from "vitest";
import { appStatusNote, byDue, dueChangeNote, dueReminder, dueSummary, parseDue, requestActionError } from "./requests";

describe("requestActionError", () => {
  const to = { status: "open" as const, isFrom: false, isTo: true, note: null };
  const from = { ...to, isFrom: true, isTo: false };
  const other = { ...to, isTo: false };

  it("받은 사람만 완료·거절, 보낸 사람만 취소", () => {
    expect(requestActionError("done", to)).toBeNull();
    expect(requestActionError("done", from)).toContain("받은 사람만");
    expect(requestActionError("declined", from)).toContain("받은 사람만");
    expect(requestActionError("canceled", from)).toBeNull();
    expect(requestActionError("canceled", to)).toContain("보낸 사람만");
    for (const a of ["done", "declined", "canceled", "reopen"] as const) expect(requestActionError(a, { ...other, note: "말" })).not.toBeNull();
  });

  it("거절과 다시 열기는 할 말이 필요하다", () => {
    expect(requestActionError("declined", to)).toContain("거절 사유");
    expect(requestActionError("declined", { ...to, note: "바빠요" })).toBeNull();
    expect(requestActionError("reopen", { ...from, status: "done" })).toContain("이유");
    expect(requestActionError("reopen", { ...from, status: "done", note: "연도도" })).toBeNull();
    expect(requestActionError("reopen", { ...to, status: "canceled", note: "할게요" })).toBeNull();
  });

  it("끝난 요청은 다시 끝낼 수 없고, 진행 중이면 다시 열 수 없다", () => {
    expect(requestActionError("done", { ...to, status: "done" })).toContain("이미 끝난");
    expect(requestActionError("canceled", { ...from, status: "declined" })).toContain("이미 끝난");
    expect(requestActionError("reopen", { ...from, note: "이유" })).toContain("이미 진행 중");
  });
});

describe("parseDue", () => {
  const now = new Date("2026-11-30T16:00:00Z"); // 12.01 01:00 KST

  it("KST 그날 끝으로 바꾸고, 오늘까지는 된다", () => {
    expect(parseDue("2026-12-01", now)).toEqual({ ok: true, at: new Date("2026-12-01T14:59:59Z") });
    expect(parseDue(null, now)).toEqual({ ok: true, at: null });
  });

  it("지난 날과 없는 날짜는 막는다", () => {
    expect(parseDue("2026-11-30", now).ok).toBe(false);
    expect(parseDue("2027-02-30", now).ok).toBe(false);
    expect(parseDue("내일", now).ok).toBe(false);
  });
});

it("dueReminder: 하루 전·당일·하루 지남만 (KST 날짜)", () => {
  const due = new Date("2026-12-01T14:59:59Z"); // 12.01 KST 끝
  const at = (s: string) => dueReminder(due, new Date(s));
  expect(at("2026-11-29T14:59:59Z")).toBeNull(); // 11.29 23:59
  expect(at("2026-11-29T15:00:00Z")).toBe("내일까지"); // 11.30 00:00
  expect(at("2026-12-01T00:05:00Z")).toBe("오늘까지"); // 12.01 09:05
  expect(at("2026-12-01T15:00:00Z")).toBe("하루 지남"); // 12.02 00:00
  expect(at("2026-12-02T15:00:00Z")).toBeNull(); // 12.03 00:00
});

it("byDue: 지났거나 가까운 순서, 기한이 없으면 뒤로", () => {
  const d = (s: string | null) => ({ dueAt: s ? new Date(s) : null });
  const sorted = [d(null), d("2026-12-03"), d(null), d("2026-11-01")].sort(byDue).map((x) => x.dueAt?.getUTCDate() ?? null);
  expect(sorted).toEqual([1, 3, null, null]);
});

describe("dueSummary", () => {
  const now = new Date("2026-12-02T03:00:00Z"); // 12.02 12:00 KST
  const end = (d: string) => new Date(`${d}T14:59:59Z`); // KST 그날 끝

  it("기한 지남과 오늘까지를 센다. 기한이 없거나 내일 이후는 세지 않는다", () => {
    expect(dueSummary([{ dueAt: end("2026-11-30") }, { dueAt: end("2026-12-01") }, { dueAt: end("2026-12-02") }, { dueAt: end("2026-12-03") }, { dueAt: null }], now)).toEqual({ overdue: 2, today: 1 });
    expect(dueSummary([], now)).toEqual({ overdue: 0, today: 0 });
  });
});

describe("appStatusNote", () => {
  it("초안 작성 중·리뷰 중이면 알리지 않는다", () => {
    expect(appStatusNote("drafting")).toBeNull();
    expect(appStatusNote("review")).toBeNull();
  });
  it("제출한 뒤면 닫으라고, 나머지는 지금 상태를 알린다", () => {
    expect(appStatusNote("submitted")).toContain("이미 제출한");
    expect(appStatusNote("result_fail")).toContain("이미 제출한");
    expect(appStatusNote("excluded")).toBe("지금 지원 상태는 ‘제외’예요");
    expect(appStatusNote("interested")).toBe("지금 지원 상태는 ‘관심’이에요");
  });
});

describe("dueChangeNote", () => {
  it("KST 날짜로 쓴다", () => {
    expect(dueChangeNote(new Date("2026-12-09T14:59:59Z"))).toBe("기한을 12월 9일로 정했어요");
  });
});
