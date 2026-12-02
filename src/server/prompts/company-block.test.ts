import { describe, expect, it } from "vitest";
import { companyBlock, factsBlock } from "./company-block";

const company = {
  name: "베어링(주)",
  industryLabel: null,
  region: "부산",
  bizType: "corporation" as const,
  foundedAt: null,
  headcount: null,
  revenueBand: null,
  certifications: [],
  ksicCodes: [],
  description: null,
};

describe("factsBlock", () => {
  it("없으면 없다고 적는다", () => {
    expect(factsBlock([])).toBe("(넣은 실적·재무 없음)");
  });

  it("종류별로 묶고 기준 시점·메모를 괄호로 붙인다 (값은 그대로)", () => {
    const text = factsBlock([
      { kind: "ip", label: "특허 등록", value: "제10-1234567호", asOf: null, note: null },
      { kind: "finance", label: "매출액", value: "3억 2천만 원", asOf: "2025년 결산", note: "재무제표" },
    ]);
    expect(text).toBe("### 재무\n- 매출액: 3억 2천만 원 (기준: 2025년 결산; 출처·메모: 재무제표)\n\n### 지식재산\n- 특허 등록: 제10-1234567호");
  });
});

describe("companyBlock", () => {
  it("실적·재무 절이 회사 프로필과 아이템 카드 사이에 들어간다", () => {
    const text = companyBlock(company, [], null, new Date("2026-12-02T00:00:00Z"), [{ kind: "people", label: "연구 인력", value: "3명", asOf: null, note: null }]);
    expect(text).toContain("## 확인된 실적·재무");
    expect(text.indexOf("## 확인된 실적·재무")).toBeLessThan(text.indexOf("## 아이템 카드"));
    expect(text).toContain("### 인력\n- 연구 인력: 3명");
  });

  it("실적을 안 넘기면 없음으로 적는다", () => {
    expect(companyBlock(company, [], null, new Date())).toContain("(넣은 실적·재무 없음)");
  });
});
