import { describe, expect, it } from "vitest";
import type { ApplicationStatus } from "./status";
import { afterAgreement, finalDateChangeText, isDueSoon, isUndated, scheduleItems, scheduleText, stepChangeText, trackingYear, trackNodes, yearSummaries, type TrackApp, type TrackStep } from "./tracking";

const kst = (s: string) => new Date(`${s}T00:00:00+09:00`);
const now = new Date("2026-12-10T10:00:00+09:00");
const step = (patch: Partial<TrackStep> = {}): TrackStep => ({
  id: "s1", kind: "presentation", label: "발표평가", eventDate: null, eventTime: null, eventText: null,
  place: null, resultDate: null, resultText: null, state: "pending", attendeeIds: [], ...patch,
});
const app = (steps: TrackStep[] = [], patch: Partial<TrackApp> = {}): TrackApp => ({ status: "submitted", finalResultDate: null, finalResultText: null, steps, ...patch });
const brief = (a: TrackApp, at = now) => scheduleItems(a, at).map((i) => `${i.type}:${i.label}`);

describe("다음 일정", () => {
  it("아무것도 모르면 확인 필요, 문구만 있으면 날짜·D-day 없이", () => {
    expect(brief(app())).toEqual(["unknown:최종 결과 발표"]);
    const [i] = scheduleItems(app([], { finalResultText: "12월 중" }), now);
    expect(i).toMatchObject({ type: "text", date: null, daysLeft: null, urgent: false });
    expect(scheduleText(i)).toBe("최종 결과 발표 12월 중 · 정확한 날짜 확인 필요");
    expect(isDueSoon(i)).toBe(false);
  });

  it("당일은 지난 것이 아니고, KST 자정이 지나면 결과 확인", () => {
    const a = app([], { finalResultDate: kst("2026-12-10") });
    expect(scheduleItems(a, new Date("2026-12-10T23:59:00+09:00"))[0]).toMatchObject({ type: "date", daysLeft: 0, urgent: true });
    const [i] = scheduleItems(a, new Date("2026-12-11T00:00:00+09:00"));
    expect(i).toMatchObject({ type: "result", daysLeft: -1 });
    expect(scheduleText(i)).toBe("최종 결과 발표일이 1일 지났어요. 결과를 적어 주세요");
  });

  it("발표 전에는 발표와 결과 발표를 모두, 발표 뒤에는 결과 발표만", () => {
    const s = step({ eventDate: kst("2026-12-12"), eventTime: "14:00", resultDate: kst("2026-12-20") });
    expect(brief(app([s], { finalResultDate: kst("2026-12-30") }))).toEqual(["date:발표평가", "date:발표평가 결과 발표", "date:최종 결과 발표"]);
    expect(brief(app([s]), kst("2026-12-13"))).toEqual(["date:발표평가 결과 발표", "unknown:최종 결과 발표"]);
  });

  it("발표가 끝났는데 결과 발표일을 모르면 확인", () => {
    const [i] = scheduleItems(app([step({ eventDate: kst("2026-12-09") })]), now);
    expect(i.type).toBe("confirm");
    expect(scheduleText(i)).toBe("발표평가 결과 발표일을 확인해 주세요");
    expect(brief(app([step({ eventDate: kst("2026-12-09"), resultText: "다음 주" })]))[0]).toBe("text:발표평가 결과 발표");
  });

  it("지난 결과 → 확인할 것 → 가까운 날짜 → 문구 순서", () => {
    const steps = [
      step({ id: "a", label: "발표평가", eventText: "1월 초" }),
      step({ id: "b", kind: "site", label: "현장평가", eventDate: kst("2026-12-15") }),
      step({ id: "c", kind: "other", label: "보완 서류", eventDate: kst("2026-12-09") }),
      step({ id: "d", kind: "document", label: "서류평가", resultDate: kst("2026-12-08") }),
    ];
    expect(brief(app(steps)).slice(0, 4)).toEqual(["result:서류평가 결과 발표", "confirm:보완 서류", "date:현장평가", "text:발표평가"]);
  });

  it("같은 날이면 시간이 빠른 것부터", () => {
    const at = (id: string, label: string, eventTime: string) => step({ id, label, eventTime, eventDate: kst("2026-12-15") });
    expect(brief(app([at("a", "오후 발표", "14:00"), at("b", "오전 발표", "09:30")])).slice(0, 2)).toEqual(["date:오전 발표", "date:오후 발표"]);
  });

  it("상태에 맞는 일정만: 기다리는 동안은 협약 제외, 선정 뒤에는 협약·기타만, 미선정·취소는 없음", () => {
    const steps = [
      step({ id: "a", resultDate: kst("2026-12-01") }),
      step({ id: "b", kind: "agreement", label: "협약", eventDate: kst("2026-12-20") }),
      step({ id: "c", kind: "other", label: "오리엔테이션", eventDate: kst("2026-12-15") }),
    ];
    const at = (status: ApplicationStatus) => brief(app(steps, { status, finalResultDate: kst("2026-12-30") }));
    expect(at("submitted")).toEqual(["result:발표평가 결과 발표", "date:오리엔테이션", "date:최종 결과 발표"]);
    expect(at("result_pass")).toEqual(["date:오리엔테이션", "date:협약 마감"]);
    expect(at("result_fail")).toEqual([]);
    expect(at("withdrawn")).toEqual([]);
    const late = scheduleItems(app([steps[1]], { status: "result_pass" }), kst("2026-12-22"))[0];
    expect(scheduleText(late)).toBe("협약 마감이 지났어요. 완료했는지 확인해 주세요");
  });

  it("탈락한 단계가 있으면 최종 결과를 묻고, 끝난 단계는 빼기", () => {
    const steps = [step({ id: "a", state: "failed", resultDate: kst("2026-12-01") }), step({ id: "b", state: "canceled", eventDate: kst("2026-12-12") })];
    expect(brief(app(steps))).toEqual(["result:최종 결과", "unknown:최종 결과 발표"]);
  });

  it("챙길 일정은 30일까지", () => {
    const due = (d: string) => isDueSoon(scheduleItems(app([], { finalResultDate: kst(d) }), now)[0]);
    expect(due("2027-01-09")).toBe(true);
    expect(due("2027-01-10")).toBe(false);
  });
});

describe("단계 줄", () => {
  const states = (a: TrackApp) => trackNodes(a).map((n) => `${n.label}:${n.state}`);
  const steps = [
    step({ id: "a", kind: "document", label: "서류평가", state: "passed" }),
    step({ id: "b", kind: "agreement", label: "협약" }),
    step({ id: "c" }),
  ];
  it("지금 단계는 하나, 협약은 최종 결과 뒤", () => {
    expect(states(app(steps))).toEqual(["서류평가:done", "발표평가:current", "최종 결과:todo", "협약:todo"]);
    expect(states(app())).toEqual(["최종 결과:current"]);
  });
  it("최종 결과는 상태를 따른다", () => {
    expect(states(app(steps, { status: "result_pass" }))).toEqual(["서류평가:done", "발표평가:todo", "최종 결과:done", "협약:current"]);
    expect(states(app([], { status: "result_fail" }))).toEqual(["최종 결과:failed"]);
    expect(states(app(steps, { status: "withdrawn" })).some((s) => s.endsWith("current"))).toBe(false);
  });
});

describe("변경 기록", () => {
  it("바뀐 날짜만 남긴다", () => {
    const before = step({ eventDate: kst("2027-01-08"), eventTime: "14:00" });
    expect(stepChangeText(before, { ...before, eventDate: kst("2027-01-10") })).toBe("발표평가: 일정 2027-01-08 14:00 → 2027-01-10 14:00");
    expect(stepChangeText(before, { ...before, resultText: "1월 중" })).toBe("발표평가: 결과 발표일 미정 → 1월 중");
    expect(stepChangeText(before, before)).toBe("발표평가: 정보를 고쳤어요");
    expect(finalDateChangeText(app(), { finalResultDate: kst("2027-01-15"), finalResultText: null })).toBe("최종 결과 발표일 미정 → 2027-01-15");
  });
});

describe("날짜를 모르는 일정", () => {
  it("문구만 있거나 아무것도 모르는 일정만, 지난 일정·날짜 있는 일정은 빼고", () => {
    const steps = [
      step({ id: "a", eventText: "1월 초" }),
      step({ id: "b", kind: "site", label: "현장평가", eventDate: kst("2026-12-15") }),
      step({ id: "c", kind: "document", label: "서류평가", resultDate: kst("2026-12-08") }),
    ];
    expect(scheduleItems(app(steps), now).filter(isUndated).map((i) => `${i.type}:${i.label}`)).toEqual(["text:발표평가", "unknown:최종 결과 발표"]);
    // 선정 뒤에는 협약·기타만, 미선정이면 없음
    const agreement = step({ id: "d", kind: "agreement", label: "협약" });
    expect(scheduleItems(app([agreement], { status: "result_pass" }), now).filter(isUndated).map((i) => i.label)).toEqual(["협약 마감"]);
    expect(scheduleItems(app([agreement], { status: "result_fail" }), now).filter(isUndated)).toEqual([]);
  });
});

describe("협약 이후", () => {
  const agreement = (state: TrackStep["state"]) => step({ id: "g", kind: "agreement", label: "협약", state });
  it("선정 + 협약이 모두 끝났고 남은 기타 일정이 없을 때만", () => {
    expect(afterAgreement(app([agreement("done")], { status: "result_pass" }))).toBe(true);
    expect(afterAgreement(app([agreement("pending")], { status: "result_pass" }))).toBe(false);
    expect(afterAgreement(app([], { status: "result_pass" }))).toBe(false);
    expect(afterAgreement(app([agreement("done"), step({ id: "o", kind: "other", label: "중간보고" })], { status: "result_pass" }))).toBe(false);
    expect(afterAgreement(app([agreement("done")], { status: "withdrawn" }))).toBe(false);
  });
});

describe("연도별 지원", () => {
  it("제출한 해는 KST 기준", () => {
    expect(trackingYear(new Date("2025-12-31T15:00:00Z"))).toBe(2026);
    expect(trackingYear(new Date("2025-12-31T14:59:00Z"))).toBe(2025);
    expect(trackingYear(null)).toBeNull();
  });

  it("해마다 상태별 건수, 최근 해부터, 제출일 없는 기록은 빼고", () => {
    const a = (status: ApplicationStatus, d: string | null) => ({ status, submittedAt: d ? kst(d) : null });
    expect(
      yearSummaries([a("submitted", "2026-11-02"), a("result_pass", "2026-03-01"), a("withdrawn", "2026-01-01"), a("result_fail", "2025-06-10"), a("result_pass", "2025-03-02"), a("submitted", null)]),
    ).toEqual([
      { year: 2026, submitted: 3, waiting: 1, pass: 1, fail: 0, withdrawn: 1 },
      { year: 2025, submitted: 2, waiting: 0, pass: 1, fail: 1, withdrawn: 0 },
    ]);
    expect(yearSummaries([])).toEqual([]);
  });
});
