// 칸 이름 → 회사 정보 키 (규칙 사전). 위에서부터 먼저 맞는 것 하나. 애매한 이름("성명")은 맞추지 않는다
// facts: 회사 프로필에 칸이 없는 값은 회사 자료(CompanyFact)의 항목 이름으로 찾는다

export type ProfileKey =
  | "ceoName"
  | "bizRegNo"
  | "corpRegNo"
  | "foundedAt"
  | "address"
  | "headcount"
  | "revenue"
  | "investment"
  | "contactEmail"
  | "contactPhone"
  | "contactTel"
  | "contactDept"
  | "contactTitle"
  | "contactName"
  | "companyName"
  | "industry"
  | "region"
  | "description";

type KeyRule = {
  key: ProfileKey;
  label: string;
  /** 칸 이름(공백 뺀 것)에 맞는 규칙 */
  re: RegExp;
  /** 회사 자료에서 찾을 때 항목 이름 규칙 (없으면 회사 프로필 칸만) */
  fact?: RegExp;
  /** 서술형이라 초안 칸이 있으면 초안을 먼저 */
  narrative?: boolean;
};

export const PROFILE_RULES: KeyRule[] = [
  { key: "ceoName", label: "대표자", re: /대표자|대표이사|대표명|대표성명|대표자명/ },
  { key: "bizRegNo", label: "사업자등록번호", re: /사업자(등록)?번호/, fact: /사업자(등록)?번호/ },
  { key: "corpRegNo", label: "법인등록번호", re: /법인(등록)?번호/, fact: /법인(등록)?번호/ },
  { key: "foundedAt", label: "설립일", re: /설립(일|일자|연월일|년월일|년도|연도)?$|개업(일|연월일|일자)|창업(일|일자)/ },
  { key: "headcount", label: "직원 수", re: /(상시)?(근로자|종업원|직원|임직원|고용)(수|인원|규모)?$|인원수|고용인원/ },
  { key: "revenue", label: "매출액", re: /매출(액)?/, fact: /매출/ },
  { key: "investment", label: "누적 투자", re: /투자(유치)?(금|금액|액|실적|규모)|누적투자/, fact: /투자/ },
  { key: "contactEmail", label: "담당자 이메일", re: /e-?mail|이메일|전자우편|메일주소/i },
  { key: "contactPhone", label: "담당자 휴대전화", re: /휴대(전화|폰)|핸드폰|휴대번호|^hp$|mobile|^연락처$|담당자연락처/i },
  { key: "contactTel", label: "사무실 전화", re: /전화(번호)?$|^tel|사무실/i },
  { key: "address", label: "본사 주소", re: /주소|소재지/ },
  { key: "contactDept", label: "담당자 부서", re: /부서/ },
  { key: "contactTitle", label: "담당자 직위", re: /직(위|급|책)/ },
  { key: "contactName", label: "신청 담당자", re: /(담당자|실무자|신청자|작성자)(명|성명|이름)?$/ },
  { key: "companyName", label: "회사명", re: /(기업|회사|업체|법인|기관|단체|신청기업)(\(기관\))?명$|^상호(명)?$|기업명|회사명/ },
  { key: "industry", label: "업종", re: /업종|업태/ },
  { key: "region", label: "지역", re: /^(소재)?지역$|소재시도|시도$/ },
  { key: "description", label: "주력 사업", re: /주력사업|주요사업|사업내용|회사소개|기업소개|사업소개|사업개요/, narrative: true },
];

export const ruleOf = (key: string) => PROFILE_RULES.find((r) => r.key === key) ?? null;

/** 칸 이름 비교용 (공백·필수 표시 뺌) */
export const labelKey = (label: string) => label.replace(/[\s*•:：()（）]/g, "").toLowerCase();

export function matchProfileKey(label: string): ProfileKey | null {
  const k = labelKey(label);
  if (!k) return null;
  return PROFILE_RULES.find((r) => r.re.test(k))?.key ?? null;
}

/** 서버가 넘겨 주는 회사 값 (회사 프로필 + 회사 자료) */
export type ProfileValues = {
  companyName: string;
  ceoName: string | null;
  address: string | null;
  region: string | null;
  foundedAt: string | null; // YYYY-MM-DD (KST)
  headcount: number | null;
  industry: string | null;
  description: string | null;
  contactName: string | null;
  contactDept: string | null;
  contactTitle: string | null;
  contactPhone: string | null;
  contactTel: string | null;
  contactEmail: string | null;
  facts: { label: string; value: string }[];
};

/** 키의 값과 출처 이름. 없으면 value=null (출처 이름은 확인 필요 문구에 쓴다) */
export function profileValue(p: ProfileValues, key: ProfileKey): { value: string | null; from: "profile" | "fact"; label: string } {
  const rule = ruleOf(key)!;
  if (rule.fact) {
    const fact = p.facts.find((f) => rule.fact!.test(labelKey(f.label)));
    return { value: fact?.value.trim() || null, from: "fact", label: fact ? fact.label : rule.label };
  }
  const raw = key === "headcount" ? (p.headcount === null ? null : String(p.headcount)) : (p[key as Exclude<ProfileKey, "headcount" | "bizRegNo" | "corpRegNo" | "revenue" | "investment">] ?? null);
  return { value: raw?.toString().trim() || null, from: "profile", label: rule.label };
}
