// 회사 프로필 완성도와 실적·재무 표기. 화면(기본 정보 탭)과 테스트가 같이 쓴다 (서버 전용 아님)

export const FACT_KINDS = ["finance", "people", "ip", "project", "award", "investment", "other"] as const;
export type FactKind = (typeof FACT_KINDS)[number];

/** 실적·재무 종류: 화면 표기·설명·항목 예시. 예시는 입력 도움(datalist)일 뿐 값은 사람이 넣는다 */
export const FACT_KIND_INFO: Record<FactKind, { label: string; help: string; examples: string[] }> = {
  finance: { label: "재무", help: "매출액·영업이익·자본금·R&D 투자액", examples: ["매출액", "영업이익", "자본금", "R&D 투자액", "수출액"] },
  people: { label: "인력", help: "상시 근로자·연구 인력·핵심 인력", examples: ["상시 근로자 수", "연구 인력", "청년 고용", "핵심 인력"] },
  ip: { label: "지식재산", help: "특허·상표·프로그램 등록 (번호와 출원·등록 여부)", examples: ["특허 등록", "특허 출원", "상표 등록", "프로그램 등록"] },
  project: { label: "수행 실적", help: "정부과제·납품·계약·PoC", examples: ["정부지원사업 수행", "납품·계약", "PoC"] },
  award: { label: "수상·선정", help: "수상, 지원사업·프로그램 선정", examples: ["수상", "선정"] },
  investment: { label: "투자 유치", help: "투자·보증·융자", examples: ["투자 유치", "보증", "융자"] },
  other: { label: "기타", help: "그 밖에 신청서에 쓸 확인된 사실", examples: [] },
};

export function isFactKind(v: string): v is FactKind {
  return (FACT_KINDS as readonly string[]).includes(v);
}

/** 종류 순서(FACT_KINDS)로 묶는다. 같은 종류 안에서는 받은 순서 그대로 (빈 종류는 뺀다) */
export function groupFacts<T extends { kind: FactKind }>(facts: T[]): { kind: FactKind; facts: T[] }[] {
  return FACT_KINDS.map((kind) => ({ kind, facts: facts.filter((f) => f.kind === kind) })).filter((g) => g.facts.length > 0);
}

// ── 완성도 ─────────────────────────────

export type ProfileInput = {
  foundedAt: Date | null;
  region: string | null;
  bizType: string | null;
  ceoBirthYear: number | null;
  headcount: number | null;
  ksicCodes: string[];
  industryLabel: string | null;
  description: string | null;
  certifications: string[];
  revenueBand: string | null;
  address: string | null;
  ceoName: string | null;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  /** 아이템 카드마다 성과 칸 */
  itemCards: { traction: string | null }[];
  /** 넣은 실적·재무 줄의 종류 */
  factKinds: FactKind[];
};

export type ProfileGroupKey = "match" | "draft" | "form";
export type ProfileCheck = { key: string; label: string; filled: boolean; href: string; missing: string };
export type ProfileGroup = { key: ProfileGroupKey; label: string; help: string; checks: ProfileCheck[]; filled: number; total: number };
export type ProfileCompleteness = { groups: ProfileGroup[]; filled: number; total: number };

const has = (v: string | number | Date | null | undefined | unknown[]) => (Array.isArray(v) ? v.length > 0 : v !== null && v !== undefined && String(v).trim() !== "");
const basic = (field: string) => `/company?tab=basic#${field}`;

/** 무엇이 비어 있고, 비우면 매칭·초안·양식에서 무슨 일이 생기는지. 계산은 여기 한 곳 */
export function profileCompleteness(p: ProfileInput): ProfileCompleteness {
  const kinds = new Set(p.factKinds);
  const groups: Omit<ProfileGroup, "filled" | "total">[] = [
    {
      key: "match",
      label: "매칭 자격 판단",
      help: "공고의 지원 자격(업력·지역·청년 등)을 맞춰 볼 때 써요",
      checks: [
        { key: "foundedAt", label: "설립일", filled: has(p.foundedAt), href: basic("foundedAt"), missing: "업력 요건이 있는 공고를 확인 필요로 남겨요" },
        { key: "region", label: "소재지", filled: has(p.region), href: basic("region"), missing: "지역 한정 공고를 걸러 내지 못해요" },
        { key: "bizType", label: "사업자 유형", filled: has(p.bizType), href: basic("bizType"), missing: "법인·개인 전용 공고를 가리지 못해요" },
        { key: "ceoBirthYear", label: "대표자 출생 연도", filled: has(p.ceoBirthYear), href: basic("ceoBirthYear"), missing: "청년 창업 요건을 판단하지 못해요" },
        { key: "headcount", label: "인원", filled: has(p.headcount), href: basic("headcount"), missing: "인원 요건을 판단하지 못해요" },
        { key: "ksicCodes", label: "업종 코드(KSIC)", filled: has(p.ksicCodes), href: basic("ksicCodes"), missing: "업종 제한 공고를 판단하지 못해요" },
      ],
    },
    {
      key: "draft",
      label: "초안 근거",
      help: "사업계획서 초안이 사실로 쓰는 재료예요. 비어 있으면 그 부분은 【확인 필요】로 남아요",
      checks: [
        { key: "description", label: "주력 사업 설명", filled: has(p.description), href: basic("description"), missing: "회사 소개 문단을 쓸 근거가 없어요" },
        { key: "industryLabel", label: "한 줄 분류", filled: has(p.industryLabel), href: basic("industryLabel"), missing: "회사를 한 줄로 소개하지 못해요" },
        { key: "certifications", label: "보유 인증·특허", filled: has(p.certifications), href: basic("certifications"), missing: "인증·가점 항목이 확인 필요로 남아요" },
        { key: "revenueBand", label: "매출 구간", filled: has(p.revenueBand), href: basic("revenueBand"), missing: "매출 요건을 판단하지 못해요" },
        { key: "itemCards", label: "아이템 카드", filled: p.itemCards.length > 0, href: "/company?tab=items", missing: "문제·해결·고객·차별점을 쓸 재료가 없어요" },
        {
          key: "traction",
          label: "아이템 성과",
          filled: p.itemCards.some((c) => has(c.traction)),
          href: "/company?tab=items",
          missing: "사용자 수·매출·계약 같은 성과 숫자가 확인 필요로 남아요",
        },
        { key: "fact-finance", label: "재무 (매출액 등)", filled: kinds.has("finance"), href: "/company?tab=facts", missing: "매출액·자본금 칸이 확인 필요로 남아요" },
        { key: "fact-people", label: "인력 (연구 인력 등)", filled: kinds.has("people"), href: "/company?tab=facts", missing: "인력 구성·고용 현황이 확인 필요로 남아요" },
        {
          key: "fact-track",
          label: "수행 실적·수상·투자",
          filled: kinds.has("project") || kinds.has("award") || kinds.has("investment"),
          href: "/company?tab=facts",
          missing: "수행 실적·수상 이력 절이 확인 필요로 남아요",
        },
      ],
    },
    {
      key: "form",
      label: "신청서 인적사항",
      help: "참여의향서·신청서 양식의 칸을 채울 때 써요",
      checks: [
        { key: "address", label: "본사 주소", filled: has(p.address), href: basic("address"), missing: "기업주소 칸을 빈 채로 남겨요" },
        { key: "ceoName", label: "대표자 이름", filled: has(p.ceoName), href: basic("ceoName"), missing: "대표자 칸을 빈 채로 남겨요" },
        { key: "contactName", label: "신청 담당자 이름", filled: has(p.contactName), href: basic("contactName"), missing: "담당자 성명 칸을 빈 채로 남겨요" },
        { key: "contactPhone", label: "담당자 휴대전화", filled: has(p.contactPhone), href: basic("contactPhone"), missing: "연락처 칸을 빈 채로 남겨요" },
        { key: "contactEmail", label: "담당자 이메일", filled: has(p.contactEmail), href: basic("contactEmail"), missing: "이메일 칸을 빈 채로 남겨요" },
      ],
    },
  ];
  const out = groups.map((g) => ({ ...g, filled: g.checks.filter((c) => c.filled).length, total: g.checks.length }));
  return { groups: out, filled: out.reduce((n, g) => n + g.filled, 0), total: out.reduce((n, g) => n + g.total, 0) };
}
