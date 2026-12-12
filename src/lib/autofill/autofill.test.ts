import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseHTML } from "linkedom";
import { describe, expect, it } from "vitest";
import { amountInUnit, formatDate, parseWon, pickOption, pickRange, splitCascade } from "./format";
import { planFields, unresolvedFields } from "./plan";
import { matchProfileKey, type ProfileValues } from "./profileKeys";
import { cleanLabel, forServer, readFields } from "./readFields";

const fixture = (name: string) => parseHTML(readFileSync(join(process.cwd(), "fixtures/webforms", name), "utf8")).document as unknown as Document;
const byLabel = (list: ReturnType<typeof readFields>, label: string) => list.find((s) => s.field.label === label)?.field;

const PROFILE: ProfileValues = {
  companyName: "베어링(주)",
  ceoName: "차영환",
  address: "부산광역시 부산진구 서전로 8, 3층 디디-01(부전동)",
  region: "부산",
  foundedAt: null,
  headcount: 7,
  industry: null,
  description: null,
  contactName: null,
  contactDept: null,
  contactTitle: null,
  contactPhone: null,
  contactTel: null,
  contactEmail: "ycha@bearing.institute",
  facts: [{ label: "사업자등록번호", value: "584-88-04064" }],
};

describe("readFields — 표 머리 칸 양식 (STEP 1)", () => {
  const list = readFields(fixture("step1.html"));

  it("칸 이름은 같은 행의 th, 필수는 * 표시", () => {
    expect(list.map((s) => s.field.label)).toEqual(["기업명", "대표자명", "사업자등록번호", "설립일", "본사 주소", "상시 근로자 수", "담당자 성명", "담당자 휴대전화", "이메일", "비밀번호 확인", "사업자등록증"]);
    expect(byLabel(list, "기업명")?.required).toBe(true);
    expect(byLabel(list, "설립일")?.required).toBe(false);
  });

  it("종류·글자 수·placeholder·보기", () => {
    expect(byLabel(list, "사업자등록번호")).toMatchObject({ kind: "text", maxLength: 10 });
    expect(byLabel(list, "설립일")?.placeholder).toBe("YYYY.MM.DD");
    expect(byLabel(list, "상시 근로자 수")).toMatchObject({ kind: "select", options: ["5인 미만", "5~9인", "10~49인", "50인 이상"] });
    expect(byLabel(list, "비밀번호 확인")?.kind).toBe("password");
    expect(byLabel(list, "사업자등록증")?.kind).toBe("file");
  });

  it("버튼은 칸이 아니다", () => {
    expect(list.some((s) => /다음|임시저장/.test(s.field.label))).toBe(false);
  });
});

describe("readFields — div 양식 (STEP 2)", () => {
  const list = readFields(fixture("step2.html"));

  it("글자 수 표시 (93/100)에서 제한, 지금 값은 길이만", () => {
    const intro = byLabel(list, "사업 소개")!;
    expect(intro).toMatchObject({ kind: "textarea", maxLength: 100, required: true, hasValue: true });
    expect(intro.currentLength).toBeGreaterThan(50);
    expect(forServer(intro)).not.toHaveProperty("currentValue");
  });

  it("같은 이름의 select 셋은 연쇄 묶음", () => {
    const items = list.filter((s) => s.field.label === "혁신성장 공동기준 품목").map((s) => s.field);
    expect(items).toHaveLength(3);
    expect(items.map((f) => f.level)).toEqual([0, 1, 2]);
    expect(new Set(items.map((f) => f.group)).size).toBe(1);
    expect(items[0].options).toEqual(["정보통신", "바이오·헬스", "에너지"]);
    expect(items[1].options).toEqual([]);
  });

  it("단위·라디오 묶음·동의", () => {
    expect(byLabel(list, "누적 투자 유치금")).toMatchObject({ unit: "억원" });
    expect(byLabel(list, "투자 단계")).toMatchObject({ kind: "radio", options: ["없음", "Seed", "Pre-A", "Series A 이상"], multi: false });
    expect(list.find((s) => s.field.kind === "agree")).toBeTruthy();
  });
});

describe("cleanLabel·matchProfileKey", () => {
  it("필수 표시·콜론·글자 수를 뺀다", () => {
    expect(cleanLabel("사업 소개 * (0/100) :")).toBe("사업 소개");
  });
  it("이메일 주소는 주소가 아니라 이메일", () => {
    expect(matchProfileKey("이메일 주소")).toBe("contactEmail");
    expect(matchProfileKey("본사 주소")).toBe("address");
    expect(matchProfileKey("대표 전화")).toBe("contactTel");
    expect(matchProfileKey("성명")).toBeNull();
  });
});

describe("format", () => {
  it("보기는 같은 글자일 때만", () => {
    expect(pickOption("정보 통신", ["정보통신", "통신"])).toBe("정보통신");
    expect(pickOption("소프트웨어 개발", ["소프트웨어"])).toBeNull();
  });
  it("구간 보기", () => {
    const opts = ["5인 미만", "5~9인", "10~49인", "50인 이상"];
    expect(pickRange(7, opts)).toBe("5~9인");
    expect(pickRange(3, opts)).toBe("5인 미만");
    expect(pickRange(120, opts)).toBe("50인 이상");
  });
  it("날짜 모양", () => {
    expect(formatDate("2025-03-04", { kind: "text", placeholder: "YYYY.MM.DD", maxLength: null })).toBe("2025.03.04");
    expect(formatDate("2025-03-04", { kind: "date", placeholder: null, maxLength: null })).toBe("2025-03-04");
    expect(formatDate("2025-03-04", { kind: "text", placeholder: null, maxLength: 8 })).toBe("20250304");
  });
  it("금액 → 단위 숫자, 어림값은 안 바꿈", () => {
    expect(parseWon("3억 2천만 원")).toBe(320_000_000);
    expect(amountInUnit("3억 2천만 원", "억원")).toBe("3.2");
    expect(amountInUnit("320,000,000원", "만원")).toBe("32000");
    expect(amountInUnit("약 3억", "억원")).toBeNull();
    expect(amountInUnit("3억 이상", "억원")).toBeNull();
  });
  it("연쇄 값 나누기", () => {
    expect(splitCascade("정보통신 › 소프트웨어 › AI 기반 SW 서비스")).toEqual(["정보통신", "소프트웨어", "AI 기반 SW 서비스"]);
  });
});

describe("planFields", () => {
  it("STEP 1: 프로필·회사 자료로 채우고, 없는 값은 확인 필요, 비밀번호·파일은 건너뜀", () => {
    const fields = readFields(fixture("step1.html")).map((s) => s.field);
    const items = planFields({ fields, profile: PROFILE, sections: [], mappings: {} });
    const by = (label: string) => items[fields.findIndex((f) => f.label === label)];
    expect(by("기업명")).toMatchObject({ action: "fill", value: "베어링(주)", selected: true, source: { kind: "profile" } });
    expect(by("사업자등록번호")).toMatchObject({ action: "fill", value: "5848804064", source: { kind: "fact" } });
    expect(by("설립일")).toMatchObject({ action: "check", value: null });
    expect(by("설립일").note).toContain("설립일");
    expect(by("상시 근로자 수")).toMatchObject({ action: "fill", value: "5~9인" });
    expect(by("담당자 휴대전화")).toMatchObject({ action: "check", value: null });
    expect(by("비밀번호 확인")).toMatchObject({ action: "skip", selected: false });
    expect(by("사업자등록증")).toMatchObject({ action: "skip" });
  });

  it("STEP 2: 초안 칸, 연쇄 선택, 이미 있는 값은 체크 해제, 글자 수 초과는 넣지 않음", () => {
    const fields = readFields(fixture("step2.html")).map((s) => s.field);
    const sections = [
      { title: "사업 소개", content: "가".repeat(120) },
      { title: "혁신성장 공동기준 품목", content: "정보통신 › 소프트웨어 › AI 기반 SW 서비스" },
      { title: "핵심 서비스 설명", content: "Kairos는 공고를 모읍니다. 【확인 필요: 도입 기관 수】" },
    ];
    const items = planFields({ fields, profile: PROFILE, sections, mappings: {} });
    const at = (label: string, n = 0) => items[fields.map((f, i) => [f, i] as const).filter(([f]) => f.label === label)[n][1]];
    expect(at("사업 소개")).toMatchObject({ action: "check", length: 120 });
    expect(at("혁신성장 공동기준 품목", 0)).toMatchObject({ action: "fill", value: "정보통신" });
    expect(at("혁신성장 공동기준 품목", 1)).toMatchObject({ action: "fill", value: "소프트웨어" });
    expect(at("혁신성장 공동기준 품목", 2)).toMatchObject({ action: "fill", value: "AI 기반 SW 서비스" });
    expect(at("핵심 서비스 설명")).toMatchObject({ action: "fill", checks: 1, source: { kind: "draft" } });
    expect(at("누적 투자 유치금")).toMatchObject({ action: "check" });
  });

  it("이미 값이 있는 칸은 넣을 수 있어도 처음엔 체크 해제", () => {
    const fields = readFields(fixture("step2.html")).map((s) => s.field);
    const items = planFields({ fields, profile: PROFILE, sections: [{ title: "사업 소개", content: "짧은 소개" }], mappings: {} });
    expect(items[0]).toMatchObject({ action: "fill", selected: false });
  });

  it("저장한 연결이 규칙보다 먼저, none이면 건너뜀", () => {
    const fields = readFields(fixture("step1.html")).map((s) => s.field);
    const items = planFields({ fields, profile: PROFILE, sections: [], mappings: { 담당자성명: "profile:ceoName", 이메일: "none" } });
    expect(items[fields.findIndex((f) => f.label === "담당자 성명")]).toMatchObject({ action: "fill", value: "차영환", source: { kind: "mapping" } });
    expect(items[fields.findIndex((f) => f.label === "이메일")]).toMatchObject({ action: "skip" });
  });

  it("금액은 회사 자료에서 단위로 바꾸고, LLM에 물어볼 칸만 남긴다", () => {
    const fields = readFields(fixture("step2.html")).map((s) => s.field);
    const profile = { ...PROFILE, facts: [...PROFILE.facts, { label: "누적 투자 유치", value: "3억 2천만 원" }] };
    const input = { fields, profile, sections: [], mappings: {} };
    const items = planFields(input);
    expect(items[fields.findIndex((f) => f.label === "누적 투자 유치금")]).toMatchObject({ action: "fill", value: "3.2" });
    expect(unresolvedFields(input, items).map((f) => f.label)).toContain("투자 단계");
  });

  it("회사 정보에 값이 없으면 같은 이름의 초안 칸을 쓴다", () => {
    const fields = readFields(fixture("step2.html")).map((s) => s.field);
    const items = planFields({ fields, profile: PROFILE, sections: [{ title: "누적 투자 유치금", content: "3억 원" }], mappings: {} });
    expect(items[fields.findIndex((f) => f.label === "누적 투자 유치금")]).toMatchObject({ action: "fill", value: "3", source: { kind: "draft" } });
  });
});

describe("fillField — 값 넣기와 되돌리기", () => {
  it("글 칸: input·change 이벤트를 보내고 되돌리면 예전 값", async () => {
    const { fillField } = await import("./fill");
    const doc = fixture("step1.html");
    const list = readFields(doc);
    const s = list.find((x) => x.field.label === "기업명")!;
    const events: string[] = [];
    s.elements[0].addEventListener("input", () => events.push("input"));
    s.elements[0].addEventListener("change", () => events.push("change"));
    const undo = await fillField(s, "베어링(주)");
    expect((s.elements[0] as HTMLInputElement).value).toBe("베어링(주)");
    expect(events).toEqual(["input", "change"]);
    undo!();
    expect((s.elements[0] as HTMLInputElement).value).toBe("");
  });

  it("select: 같은 글자의 보기만 고르고, 없으면 null", async () => {
    const { fillField } = await import("./fill");
    const list = readFields(fixture("step1.html"));
    const s = list.find((x) => x.field.label === "상시 근로자 수")!;
    const opt = s.field.options[1];
    expect(await fillField(s, opt)).not.toBeNull();
    const sel = s.elements[0] as HTMLSelectElement;
    expect([...sel.options].find((o) => o.value === sel.value)?.textContent?.trim()).toBe(opt);
    expect(await fillField(s, "없는 보기")).toBeNull();
  });

  it("비밀번호·파일 칸은 넣지 않는다", async () => {
    const { fillField } = await import("./fill");
    const list = readFields(fixture("step1.html"));
    for (const s of list.filter((x) => x.field.kind === "password" || x.field.kind === "file")) expect(await fillField(s, "x")).toBeNull();
  });
});
