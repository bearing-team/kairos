import { describe, expect, it } from "vitest";
import { groupFacts, isFactKind, profileCompleteness, type ProfileInput } from "./companyProfile";

const empty: ProfileInput = {
  foundedAt: null,
  region: null,
  bizType: null,
  ceoBirthYear: null,
  headcount: null,
  ksicCodes: [],
  industryLabel: null,
  description: null,
  certifications: [],
  revenueBand: null,
  address: null,
  ceoName: null,
  contactName: null,
  contactPhone: null,
  contactEmail: null,
  itemCards: [],
  factKinds: [],
};

describe("profileCompleteness", () => {
  it("빈 프로필은 하나도 안 채워짐", () => {
    const r = profileCompleteness(empty);
    expect(r.filled).toBe(0);
    expect(r.total).toBe(20);
    expect(r.groups.map((g) => g.key)).toEqual(["match", "draft", "form"]);
  });

  it("공백만 있는 값·빈 목록은 비어 있는 것으로 본다", () => {
    const r = profileCompleteness({ ...empty, description: "  ", ksicCodes: [] });
    const all = r.groups.flatMap((g) => g.checks);
    expect(all.find((c) => c.key === "description")?.filled).toBe(false);
    expect(all.find((c) => c.key === "ksicCodes")?.filled).toBe(false);
  });

  it("인원 0명도 채운 값이다", () => {
    const r = profileCompleteness({ ...empty, headcount: 0 });
    expect(r.groups[0].checks.find((c) => c.key === "headcount")?.filled).toBe(true);
  });

  it("아이템 카드가 있어도 성과가 비면 성과는 빈 칸", () => {
    const r = profileCompleteness({ ...empty, itemCards: [{ traction: null }, { traction: " " }] });
    const draft = r.groups[1].checks;
    expect(draft.find((c) => c.key === "itemCards")?.filled).toBe(true);
    expect(draft.find((c) => c.key === "traction")?.filled).toBe(false);
  });

  it("실적은 종류로 센다 (수상·투자도 수행 실적 묶음)", () => {
    const r = profileCompleteness({ ...empty, factKinds: ["finance", "award"] });
    const draft = r.groups[1].checks;
    expect(draft.find((c) => c.key === "fact-finance")?.filled).toBe(true);
    expect(draft.find((c) => c.key === "fact-people")?.filled).toBe(false);
    expect(draft.find((c) => c.key === "fact-track")?.filled).toBe(true);
  });

  it("빈 칸 링크는 그 칸으로 간다", () => {
    const r = profileCompleteness(empty);
    expect(r.groups[0].checks[0].href).toBe("/company?tab=basic#foundedAt");
    expect(r.groups[2].filled).toBe(0);
  });
});

describe("groupFacts", () => {
  it("종류 순서로 묶고 빈 종류는 뺀다", () => {
    const g = groupFacts([
      { kind: "ip" as const, id: "a" },
      { kind: "finance" as const, id: "b" },
      { kind: "ip" as const, id: "c" },
    ]);
    expect(g.map((x) => x.kind)).toEqual(["finance", "ip"]);
    expect(g[1].facts.map((f) => f.id)).toEqual(["a", "c"]);
  });

  it("isFactKind", () => {
    expect(isFactKind("finance")).toBe(true);
    expect(isFactKind("revenue")).toBe(false);
  });
});
