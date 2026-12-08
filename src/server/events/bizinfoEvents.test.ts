import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseKstDate } from "@/server/sources/dates";
import { SourceError } from "@/server/sources/types";
import {
  DEADLINE_CHECK,
  PLACE_CHECK,
  bizinfoEventRegions,
  extractBizinfoEventItems,
  parseBizinfoEvent,
  parseBizinfoEvents,
  planBizinfoEvents,
  skipReason,
} from "./bizinfoEvents";

const sample = JSON.parse(readFileSync(path.join(process.cwd(), "fixtures/events/bizinfo-spec-sample.json"), "utf8"));
const day = (s: string) => parseKstDate(s)!;

/** 명세 예시를 바탕으로 값만 바꾼 행사 */
const item = (over: Record<string, string>) => ({ ...sample[0], ...over });

describe("extractBizinfoEventItems", () => {
  it("최상위 배열이나 객체 안의 행사 배열을 찾는다", () => {
    expect(extractBizinfoEventItems(sample)).toHaveLength(1);
    expect(extractBizinfoEventItems({ jsonArray: sample })).toHaveLength(1);
    expect(extractBizinfoEventItems({ items: [] })).toEqual([]);
  });
  it("행사 배열이 없으면 SourceError", () => {
    expect(() => extractBizinfoEventItems({ foo: [{ pblancId: "x" }] })).toThrow(SourceError);
  });
});

describe("parseBizinfoEvent (명세 샘플)", () => {
  const [e] = parseBizinfoEvents(sample);
  it("API 값을 행사 칸으로 옮긴다", () => {
    expect(e.id).toBe("EVEN_000000000058642");
    expect(e.input.title).toBe("[전국] 2022년 4월 (예비)사회적기업 상시설명회 개최 안내");
    expect(e.input.organizer).toBe("커뮤니티와 경제");
    expect(e.input.startDate).toEqual(day("2022-04-13"));
    expect(e.input.endDate).toBeNull(); // 하루짜리
    expect(e.input.dateText).toBe("2022.04.13");
    expect(e.input.summary).toBe("사업설명회 · 행사 설명 본문");
    expect(e.input.url).toBe("http://www.cne.or.kr/bbs/board.php?bo_table=notice&wr_id=1839");
  });
  it("장소는 지어내지 않고 확인할 점으로 남긴다", () => {
    expect(e.input.venue).toBeNull();
    expect(e.input.checks).toEqual([PLACE_CHECK]);
  });
  it("접수기간 끝날이 신청 마감", () => {
    expect(e.option).toMatchObject({ kind: "visit", label: "신청", applyEnd: day("2022-04-13"), applyText: null });
    expect(e.applyEnd).toEqual(day("2022-04-13"));
  });
  it("전국 행사는 지역이 없다 (해시태그의 지역은 쓰지 않음)", () => {
    expect(e.regions).toEqual([]);
    expect(e.input.region).toBeNull();
  });
});

describe("parseBizinfoEvent (값이 빠지거나 다를 때)", () => {
  it("ID나 제목이 없으면 버린다", () => {
    expect(parseBizinfoEvent(item({ seq: "", eventInfoId: "" }))).toBeNull();
    expect(parseBizinfoEvent(item({ title: "", nttNm: "" }))).toBeNull();
  });
  it("다른 이름의 칸도 읽는다", () => {
    const e = parseBizinfoEvent({ eventInfoId: "EVEN_1", nttNm: "행사", BeginEndDe: "20261216 ~ 20261217", originEngnNm: "기관" })!;
    expect(e.id).toBe("EVEN_1");
    expect(e.input.dateText).toBe("2026.12.16 ~ 2026.12.17");
    expect(e.input.endDate).toEqual(day("2026-12-17"));
    expect(e.input.organizer).toBe("기관");
  });
  it("접수기간이 없으면 마감도 확인할 점, 원문은 남긴다", () => {
    const none = parseBizinfoEvent(item({ rceptPd: "" }))!;
    expect(none.option.applyEnd).toBeNull();
    expect(none.input.checks).toEqual([PLACE_CHECK, DEADLINE_CHECK]);
    const text = parseBizinfoEvent(item({ rceptPd: "선착순 마감" }))!;
    expect(text.option.applyText).toBe("선착순 마감");
  });
  it("출처 URL이 없으면 기업마당 상세", () => {
    const e = parseBizinfoEvent(item({ originUrl: "", originUrlAdres: "" }))!;
    expect(e.input.url).toContain("bizinfo.go.kr");
    expect(e.option.applyUrl).toBeNull();
  });
});

describe("bizinfoEventRegions", () => {
  it("areaNm → 제목 [지역] → 해시태그", () => {
    expect(bizinfoEventRegions({ areaNm: "부산" }, "x")).toEqual(["부산"]);
    expect(bizinfoEventRegions({ areaNm: "전국", hashTags: "부산" }, "x")).toEqual([]);
    expect(bizinfoEventRegions({}, "[경남] 설명회")).toEqual(["경남"]);
    expect(bizinfoEventRegions({ hashTags: "2026,창업,서울" }, "설명회")).toEqual(["서울"]);
    expect(bizinfoEventRegions({ hashTags: "전남광주" }, "설명회")).toEqual(["전남", "광주"]);
  });
});

describe("skipReason · planBizinfoEvents", () => {
  const today = day("2026-12-08");
  const ev = (id: string, over: Record<string, string> = {}) =>
    parseBizinfoEvent(item({ seq: id, eventInfoId: id, eventPeriod: "20261220 ~ 20261220", rceptPd: "2026-12-01 ~ 2026-12-18", areaNm: "전국", ...over }))!;

  it("끝난 행사·접수 끝난 행사·먼 지역은 넣지 않는다", () => {
    expect(skipReason(ev("a", { eventPeriod: "20261201 ~ 20261207" }), today, "부산")).toBe("ended");
    expect(skipReason(ev("b", { rceptPd: "2026-11-01 ~ 2026-12-07" }), today, "부산")).toBe("closed");
    expect(skipReason(ev("c", { areaNm: "서울" }), today, "부산")).toBe("far");
  });
  it("오늘 끝나는 행사·접수, 가까운 지역, 전국, 온라인, 회사 지역 모름은 넣는다", () => {
    expect(skipReason(ev("a", { eventPeriod: "20261208 ~ 20261208", rceptPd: "2026-12-01 ~ 2026-12-08" }), today, "부산")).toBeNull();
    expect(skipReason(ev("b", { areaNm: "경남" }), today, "부산")).toBeNull();
    expect(skipReason(ev("c"), today, "부산")).toBeNull();
    expect(skipReason(ev("d", { areaNm: "서울", title: "온라인 설명회" }), today, "부산")).toBeNull();
    expect(skipReason(ev("e", { areaNm: "서울" }), today, null)).toBeNull();
  });
  it("행사일이 없어도 넣는다 (애매하면 넣음)", () => {
    expect(skipReason(ev("a", { eventPeriod: "", BeginEndDe: "" }), today, "부산")).toBeNull();
  });

  it("본 행사는 빼고, 거른 것은 판단 끝, 넘친 것은 다음에", () => {
    const events = [
      ev("known"),
      ev("far", { areaNm: "서울" }),
      ev("late", { eventPeriod: "20270110 ~ 20270110" }),
      ev("soon", { eventPeriod: "20261210 ~ 20261210" }),
      ev("mid"),
      ev("soon"), // 같은 응답 안 중복
    ];
    const plan = planBizinfoEvents(events, { known: new Set(["known"]), today, companyRegion: "부산", max: 2 });
    expect(plan.save.map((e) => e.id)).toEqual(["soon", "mid"]);
    expect(plan.skipped).toEqual([{ id: "far", reason: "far" }]);
    expect(plan.later).toBe(1);
  });
});
