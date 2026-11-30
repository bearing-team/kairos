import { describe, expect, it } from "vitest";
import { mergeStep, type StepForm } from "@/lib/noticeSchedule";
import type { ScheduleExtract } from "@/server/prompts/schedule-extract.v1";
import { toCandidates, type NoticeApp } from "./notice";

const now = new Date("2026-11-30T10:00:00+09:00");
// 직접 쓴 예시 안내문
const NOTICE = `[안내] 서류평가를 통과하셨습니다.
1. 발표평가: 2026. 12. 8.(화) 오후 2시
 - 장소: 부산창업센터
   3층 대회의실
 - 준비물: 발표자료 10부, 신분증
 - 접속: https://example.go.kr/meet/1
2. 최종 결과 발표: 12월 중
3. 협약 체결: 12월 28일까지`;

type Item = ScheduleExtract["items"][number];
const item = (o: Partial<Item>): Item => ({ kind: "presentation", label: null, eventDate: null, eventTime: null, place: null, url: null, resultDate: null, prepare: [], quote: null, ...o });
const step = (id: string, kind: NoticeApp["steps"][number]["kind"], label: string, state: NoticeApp["steps"][number]["state"] = "pending") => ({ id, kind, label, state });
const run = (items: Item[], steps: NoticeApp["steps"] = [], status: NoticeApp["status"] = "submitted") => toCandidates({ items }, NOTICE, { status, steps }, now);

describe("안내문 → 일정 후보", () => {
  it("안내문에 있는 값만 옮기고 날짜·시간을 읽는다", () => {
    const [c] = run([
      item({
        label: "발표평가", eventDate: "2026. 12. 8.(화)", eventTime: "오후 2시", place: "부산창업센터 3층 대회의실", url: "https://example.go.kr/meet/1",
        prepare: ["발표자료 10부", "노트북"], quote: "1. 발표평가: 2026. 12. 8.(화) 오후 2시",
      }),
    ]);
    expect(c).toMatchObject({ eventDate: "2026-12-08", eventTime: "14:00", place: "부산창업센터 3층 대회의실", url: "https://example.go.kr/meet/1", memo: "발표자료 10부", checks: [] });
    expect(c.quote).toContain("발표평가");
  });
  it("안내문에 없는 날짜·장소·주소·이름은 비운다", () => {
    const [c] = run([item({ label: "온라인 면접", eventDate: "2026-12-09", eventTime: "15:00", place: "서울", url: "https://evil.example.com", resultDate: "2026. 12. 20.", quote: "없는 문장" })]);
    expect(c).toMatchObject({ label: "발표평가", eventDate: "", eventTime: "", eventText: "", place: "", url: "", resultDate: "", resultText: "", quote: null });
    expect(c.checks).toEqual(["안내문에 없는 날짜라 뺐어요", "결과 발표일: 안내문에 없는 날짜라 뺐어요"]);
  });
  it("문구만 있거나 연도가 없으면 날짜를 비우고 원문을 남긴다", () => {
    const [f, a] = run([item({ kind: "final", resultDate: "12월 중" }), item({ kind: "agreement", eventDate: "12월 28일" })]);
    expect(f).toMatchObject({ kind: "final", resultDate: "", resultText: "12월 중", stepId: null });
    expect(a).toMatchObject({ eventDate: "", eventText: "12월 28일", checks: ["연도가 적혀 있지 않아 날짜를 비웠어요"] });
  });
  it("값이 하나도 없는 항목은 뺀다", () => {
    expect(run([item({ kind: "document", label: "서류평가" })])).toEqual([]);
  });
  it("진행 전인 같은 종류가 하나일 때만 기존 단계에 잇고, 한 단계에 두 번 잇지 않는다", () => {
    const p = item({ eventDate: "2026. 12. 8.(화)" });
    expect(run([p, p], [step("s1", "presentation", "발표평가")]).map((c) => c.stepId)).toEqual(["s1", null]);
    expect(run([p], [step("s1", "presentation", "1차"), step("s2", "presentation", "2차")])[0].stepId).toBeNull();
    expect(run([p], [step("s1", "presentation", "발표평가", "passed")])[0].stepId).toBeNull();
    expect(run([item({ kind: "other", label: "준비물", eventDate: "12월 28일" })], [step("s1", "other", "보완 서류")])[0].stepId).toBeNull();
  });
  it("선정된 뒤에는 협약·기타만", () => {
    const items = [item({ eventDate: "2026. 12. 8.(화)" }), item({ kind: "final", resultDate: "12월 중" }), item({ kind: "agreement", eventDate: "12월 28일" })];
    expect(run(items, [], "result_pass").map((c) => c.kind)).toEqual(["agreement"]);
  });
});

describe("기존 단계에 덮어쓰기", () => {
  const before: StepForm = { kind: "presentation", label: "2차 발표", eventDate: "2026-12-05", eventTime: "10:00", eventText: "", place: "서울", url: "", resultDate: "", resultText: "발표 후 2주", memo: "발표자 정하기" };
  const [c] = run([item({ eventDate: "2026. 12. 8.(화)", prepare: ["발표자료 10부"] })]);

  it("후보에 있는 칸만 바꾸고, 날짜가 바뀌면 예전 시간을 지운다", () => {
    expect(mergeStep(before, c)).toEqual({ ...before, eventDate: "2026-12-08", eventTime: "", memo: "발표자 정하기\n발표자료 10부" });
    expect(mergeStep({ ...before, eventDate: "2026-12-08" }, c).eventTime).toBe("10:00");
  });
  it("문구만 찾았으면 이미 있는 날짜를 지우지 않고, 날짜를 찾으면 예전 문구를 지운다", () => {
    const text = { ...c, eventDate: "", eventText: "12월 중" };
    expect(mergeStep(before, text)).toMatchObject({ eventDate: "2026-12-05", eventText: "", eventTime: "10:00" });
    expect(mergeStep({ ...before, eventDate: "", eventTime: "", eventText: "1월" }, text).eventText).toBe("12월 중");
    expect(mergeStep(before, { ...c, resultDate: "2026-12-20" })).toMatchObject({ resultDate: "2026-12-20", resultText: "" });
  });
});
