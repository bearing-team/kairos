import { describe, expect, it } from "vitest";
import { allowedNext, checkRecordSubmission, checkTransition } from "./transitions";

describe("상태 전이", () => {
  it("정상 흐름", () => {
    for (const [a, b] of [["new", "triage"], ["triage", "drafting"], ["drafting", "review"], ["review", "submitted"], ["submitted", "result_pass"]] as const) {
      expect(checkTransition(a, b)).toEqual({ ok: true });
    }
  });
  it("건너뛰기·되돌리기 제한", () => {
    expect(checkTransition("new", "submitted").ok).toBe(false);
    expect(checkTransition("result_pass", "excluded").ok).toBe(false);
    expect(checkTransition("drafting", "drafting").ok).toBe(false);
  });
  it("리뷰 없이 제출은 사유 필수", () => {
    expect(checkTransition("drafting", "submitted", " ").ok).toBe(false);
    expect(checkTransition("drafting", "submitted", "마감이 급해요").ok).toBe(true);
    expect(checkTransition("interested", "submitted", "마감이 급해요").ok).toBe(false);
  });
  it("제외는 사유 필수, 어느 진행 단계에서든", () => {
    expect(checkTransition("review", "excluded", "")).toEqual({ ok: false, error: "제외 사유를 적어 주세요" });
    expect(checkTransition("review", "excluded", "일정이 안 맞음").ok).toBe(true);
    expect(allowedNext("excluded")).toEqual(["triage", "interested"]);
  });
  it("제출한 뒤에는 제외 대신 취소·포기(사유 필수), 되돌리면 제출 완료로", () => {
    expect(checkTransition("submitted", "excluded", "포기").ok).toBe(false);
    expect(checkTransition("submitted", "withdrawn", " ").ok).toBe(false);
    expect(checkTransition("submitted", "withdrawn", "일정이 겹침").ok).toBe(true);
    expect(checkTransition("result_pass", "withdrawn", "협약 포기").ok).toBe(true);
    expect(checkTransition("result_fail", "withdrawn", "포기").ok).toBe(false);
    expect(allowedNext("withdrawn")).toEqual(["submitted"]);
  });
  it("지원 중: 제출 전 어디서든 들어가고, 제출은 사유 없이", () => {
    for (const from of ["new", "triage", "interested", "drafting"] as const) expect(checkTransition(from, "applying").ok).toBe(true);
    expect(checkTransition("review", "applying").ok).toBe(false);
    expect(checkTransition("applying", "submitted")).toEqual({ ok: true });
    expect(checkTransition("applying", "drafting").ok).toBe(true);
    expect(checkTransition("applying", "excluded", "").ok).toBe(false);
    expect(checkTransition("applying", "excluded", "일정이 안 맞음").ok).toBe(true);
    expect(checkTransition("applying", "review").ok).toBe(false);
    expect(checkRecordSubmission("applying").ok).toBe(true);
  });
  it("밖에서 낸 지원 기록은 제출 전 상태에서만", () => {
    for (const s of ["new", "triage", "interested", "drafting", "review", "excluded"] as const) expect(checkRecordSubmission(s).ok).toBe(true);
    for (const s of ["submitted", "result_pass", "result_fail", "withdrawn"] as const) expect(checkRecordSubmission(s).ok).toBe(false);
  });
  it("1차 분류: 새 공고·검토 전 → 관심 / 제외, 관심 해제는 검토 전으로", () => {
    for (const from of ["new", "triage"] as const) {
      expect(checkTransition(from, "interested").ok).toBe(true);
      expect(checkTransition(from, "excluded", "관심 없음").ok).toBe(true);
    }
    expect(checkTransition("interested", "triage").ok).toBe(true);
    expect(checkTransition("interested", "drafting").ok).toBe(true);
    expect(checkTransition("interested", "excluded", "분야 다름").ok).toBe(true);
    expect(checkTransition("interested", "new").ok).toBe(false);
  });
});
