import { describe, expect, it } from "vitest";
import { quoted, readDate, readTime } from "./noticeDates";

const now = new Date("2026-11-30T10:00:00+09:00");
const date = (raw: string, notice = `일시: ${raw} 예정`) => readDate(raw, notice, now);

describe("안내문의 날짜", () => {
  it("연도가 적힌 여러 표기", () => {
    for (const raw of ["2026년 12월 8일", "2026. 12. 8.(화)", "2026-12-08", "2026.12.08 (화요일)", "'26.12.8(화)", "2026/12/8"]) expect(date(raw).date, raw).toBe("2026-12-08");
  });
  it("연도가 없으면 요일로 정해질 때만, 아니면 비우고 원문만", () => {
    expect(date("12월 8일(화)").date).toBe("2026-12-08");
    expect(date("1. 12. 화요일").date).toBe("2027-01-12");
    expect(date("12월 8일")).toEqual({ date: null, text: "12월 8일", check: "연도가 적혀 있지 않아 날짜를 비웠어요" });
    // 사업 이름의 연도를 날짜의 연도로 쓰지 않는다
    expect(date("12월 8일", "2027년 초기창업패키지 발표평가는 12월 8일에 합니다").date).toBeNull();
  });
  it("기간 뒤 날짜는 앞 날짜의 연도를 따르고, 해가 바뀌면 다음 해", () => {
    expect(readDate("12. 10.", "협약 기간: 2026. 12. 1. ~ 12. 10.", now).date).toBe("2026-12-10");
    expect(readDate("1. 5.(화)", "협약: 2026. 12. 20.(일) ~ 1. 5.(화)", now).date).toBe("2027-01-05");
  });
  it("연도를 빼고 옮겨도 그 자리의 날짜로 읽는다", () => {
    expect(readDate("12. 8.", "발표: 2026. 12. 8.(화)", now).date).toBe("2026-12-08");
  });
  it("요일이 틀리거나 없는 날짜, 여러 날짜는 비운다", () => {
    expect(date("2026. 12. 8.(수)")).toMatchObject({ date: null, check: "날짜와 요일이 맞지 않아 날짜를 비웠어요" });
    expect(date("2026. 2. 30.").date).toBeNull();
    expect(date("2026. 12. 8. ~ 12. 10.")).toMatchObject({ date: null, text: "2026. 12. 8. ~ 12. 10." });
    expect(readDate("12월 8일", "서류 2026년 12월 8일, 최종 2027년 12월 8일", now).date).toBeNull();
  });
  it("실제 안내문의 표기 (예술경영지원센터 서류심의 결과 2024·2026)", () => {
    const range = "2024. 4. 24.(수) - 4. 26.(금)";
    expect(readDate(range, `ㅇ 발표심의 : ${range}`, now)).toEqual({ date: null, text: range, check: "날짜가 여러 개라 비웠어요" });
    expect(readDate("2026. 6. 1.(월)", "ㅇ (발표심의) 2026. 6. 1.(월) * 세부 일정은 개별 안내 예정", now).date).toBe("2026-06-01");
  });
  it("날짜가 아닌 문구는 그대로, 안내문에 없으면 버린다", () => {
    expect(date("12월 중")).toEqual({ date: null, text: "12월 중", check: null });
    expect(date("발표평가 후 2주 이내").date).toBeNull();
    expect(readDate("2026-12-09", "발표: 2026-12-08", now)).toMatchObject({ date: null, text: null });
    expect(readDate("12. 1", "발표: 2026. 12. 10.", now)).toMatchObject({ date: null, text: null });
    expect(date("")).toEqual({ date: null, text: null, check: null });
  });
});

describe("안내문의 시간과 원문", () => {
  const time = (raw: string) => readTime(raw, `시간 ${raw}`).time;
  it("24시간·오전·오후", () => {
    expect(["14:00~15:00", "오후 2시 30분", "오후 2시 반", "오전 9시", "14시", "09:30", "오후 12시", "오전 12시"].map(time)).toEqual(["14:00", "14:30", "14:30", "09:00", "14:00", "09:30", "12:00", "00:00"]);
  });
  it("오전·오후를 모르거나 안내문에 없으면 비운다", () => {
    expect(readTime("2시", "발표 2시")).toEqual({ time: null, check: "시간을 확인해 주세요 (2시)" });
    expect(time("25:00")).toBeNull();
    expect(readTime("15:00", "발표 14:00").time).toBeNull();
  });
  it("줄바꿈이 달라도 같은 글로 본다", () => {
    expect(quoted("부산창업센터 3층", "장소: 부산창업센터\n  3층")).toBe("부산창업센터 3층");
    expect(quoted("서울", "장소: 부산")).toBeNull();
  });
});
