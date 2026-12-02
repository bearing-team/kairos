import { describe, expect, it } from "vitest";
import { eventDdayLabel } from "./dday";
import { checkEventTransition, eventDateLabel, eventDedupeKey, eventEnded, eventFollowUp, eventMonthLabel, nextDeadline, primaryEventAction } from "./events";

const d = (s: string) => new Date(`${s}T00:00:00+09:00`);
const now = new Date("2026-11-29T10:00:00+09:00");

describe("행사 상태", () => {
  it("순서대로 바꾸고, 안 가면 이유가 필요하다", () => {
    expect(checkEventTransition("pending", "going", null, now).ok).toBe(true);
    expect(checkEventTransition("pending", "attended", null, now).ok).toBe(false);
    expect(checkEventTransition("going", "going", null, now).ok).toBe(false);
    expect(checkEventTransition("going", "skipped", null, now, " ").ok).toBe(false);
    expect(checkEventTransition("going", "skipped", null, now, "일정이 겹쳐요").ok).toBe(true);
  });
  it("시작 전에는 다녀옴으로 바꿀 수 없다 (당일부터 가능)", () => {
    expect(checkEventTransition("registered", "attended", d("2026-11-30"), now).ok).toBe(false);
    expect(checkEventTransition("registered", "attended", d("2026-11-29"), now).ok).toBe(true);
  });
});

describe("신청 마감", () => {
  const o = (end: string | null, selected = false) => ({ applyEnd: end ? d(end) : null, selected });
  it("가장 가까운 마감, 고른 방식이 있으면 그것만", () => {
    expect(nextDeadline([o("2026-12-10"), o("2026-12-03"), o("2026-11-20")], now)).toMatchObject({ kind: "date", daysLeft: 4, urgent: true });
    expect(nextDeadline([o("2026-12-10", true), o("2026-12-03")], now)).toMatchObject({ kind: "date", daysLeft: 11, urgent: false });
    expect(nextDeadline([o("2026-11-29")], now)).toMatchObject({ kind: "date", daysLeft: 0 });
  });
  it("모르면 확인 필요, 다 지났으면 마감", () => {
    expect(nextDeadline([], now).kind).toBe("unknown");
    expect(nextDeadline([o("2026-11-20"), o(null)], now).kind).toBe("unknown");
    expect(nextDeadline([o("2026-11-28")], now).kind).toBe("closed");
  });
});

describe("행사 날짜", () => {
  it("D-day와 기간", () => {
    expect(eventDdayLabel(d("2026-12-16"), null, now)).toBe("D-17");
    expect(eventDdayLabel(d("2026-11-29"), null, now)).toBe("오늘");
    expect(eventDdayLabel(d("2026-11-28"), d("2026-11-30"), now)).toBe("진행 중");
    expect(eventDdayLabel(d("2026-11-28"), null, now)).toBe("끝남");
    expect(eventDdayLabel(null, null, now)).toBe("일정 확인 필요");
    expect(eventDateLabel(d("2026-12-16"), null)).toBe("12.16(수)");
    expect(eventDateLabel(d("2026-12-09"), d("2026-12-11"))).toBe("12.09(수) – 12.11(금)");
  });
  it("같은 행사 키: 띄어쓰기는 무시, 연도·지역이 다르면 다른 행사", () => {
    expect(eventDedupeKey("2026 LIPS Connect-UP", "2026-12-16")).toBe(eventDedupeKey("2026 LIPS connect up", "2026-12-16"));
    expect(eventDedupeKey("[부산] 데모데이", "2026-12-16")).not.toBe(eventDedupeKey("[서울] 데모데이", "2026-12-16"));
    expect(eventDedupeKey("COMEUP", "2026-12-09")).not.toBe(eventDedupeKey("COMEUP", "2027-12-09"));
  });
});

describe("신청 마감 원문", () => {
  const o = (end: string | null, text: string | null = null, selected = false) => ({ applyEnd: end ? d(end) : null, applyText: text, selected });
  it("날짜 없이 원문만 있으면 그 글자, 원문도 없는 방식이 있으면 확인 필요", () => {
    expect(nextDeadline([o(null, "선착순")], now)).toEqual({ kind: "text", text: "선착순" });
    expect(nextDeadline([o(null, "선착순"), o(null)], now).kind).toBe("unknown");
    expect(nextDeadline([o("2026-11-20"), o(null, "행사 전날까지")], now)).toEqual({ kind: "text", text: "행사 전날까지" });
    expect(nextDeadline([o("2026-12-03"), o(null, "선착순")], now)).toMatchObject({ kind: "date", daysLeft: 4 });
  });
});

describe("끝난 뒤 챙길 일", () => {
  const e = (status: Parameters<typeof eventFollowUp>[0]["status"], start: string | null, memo: string | null = null, end: string | null = null) => ({
    status,
    startDate: start ? d(start) : null,
    endDate: end ? d(end) : null,
    memo,
  });
  it("끝났는데 갈 예정·신청 완료면 참석 여부, 다녀왔는데 메모가 없으면 기록", () => {
    expect(eventFollowUp(e("registered", "2026-11-28"), now)).toBe("attendance");
    expect(eventFollowUp(e("going", "2026-11-27", null, "2026-11-29"), now)).toBeNull(); // 오늘이 마지막 날
    expect(eventFollowUp(e("going", "2026-12-01"), now)).toBeNull();
    expect(eventFollowUp(e("going", null), now)).toBeNull();
    expect(eventFollowUp(e("attended", "2026-11-20"), now)).toBe("record");
    expect(eventFollowUp(e("attended", "2026-11-20", "VC 두 곳과 만남"), now)).toBeNull();
    expect(eventFollowUp(e("pending", "2026-11-20"), now)).toBeNull();
    expect(eventEnded(d("2026-11-28"), null, now)).toBe(true);
    expect(eventEnded(null, null, now)).toBe(false);
  });
  it("주요 버튼: 끝났으면 다녀왔어요, 아니면 앞 단계", () => {
    expect(primaryEventAction("pending", ["going", "registered", "skipped"], false)).toBe("going");
    expect(primaryEventAction("going", ["registered", "attended", "pending", "skipped"], true)).toBe("attended");
    expect(primaryEventAction("going", ["registered", "pending", "skipped"], false)).toBe("registered");
    expect(primaryEventAction("pending", ["going", "registered", "skipped"], true)).toBeNull();
    expect(primaryEventAction("attended", ["registered", "going"], true)).toBeNull();
  });
  it("달 묶음 이름", () => {
    expect(eventMonthLabel(d("2026-12-16"), now)).toBe("12월");
    expect(eventMonthLabel(d("2027-01-14"), now)).toBe("2027년 1월");
    expect(eventMonthLabel(null, now)).toBe("날짜 미정");
  });
});
