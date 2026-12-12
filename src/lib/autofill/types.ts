// 신청 사이트 자동 채우기(크롬 확장)에서 확장·서버가 같이 쓰는 모양 (docs/briefs/autofill-extension.md)
// 순수 타입만. 확장 번들에도 들어가니 서버 코드를 import하지 않는다

export const INPUT_KINDS = ["text", "textarea", "number", "date", "tel", "email", "select", "radio", "checkbox", "agree", "file", "password", "unsupported"] as const;
export type InputKind = (typeof INPUT_KINDS)[number];

/** 열린 화면에서 찾은 칸 하나. 확장이 서버로 보내는 건 이것뿐 (값 자체는 currentValue를 넣었을 때만) */
export type WebField = {
  /** 화면 안에서만 쓰는 이름 (id·name·순번). 같은 화면이면 늘 같다 */
  key: string;
  label: string;
  kind: InputKind;
  required: boolean;
  /** maxlength 또는 화면의 "(93/100)" 표시. 둘 다 없으면 null */
  maxLength: number | null;
  /** 칸 뒤 단위 글자 (억원·명·%) */
  unit: string | null;
  /** select·라디오·체크박스 보기 (빈 "선택" 보기는 뺌) */
  options: string[];
  /** 체크박스 묶음처럼 여러 개를 고를 수 있으면 true */
  multi: boolean;
  placeholder: string | null;
  /** 지금 들어 있는 값의 글자 수 (값 자체는 보내지 않는다) */
  currentLength: number;
  hasValue: boolean;
  /** 같은 이름 아래 여러 select가 이어지면(연쇄 선택) 같은 group, levelIndex는 0부터 */
  group: string | null;
  level: number;
  /** 사람이 "가져가기"로 고른 칸만: 사이트에 들어 있던 글 */
  currentValue?: string;
};

/** 칸 값을 어디서 가져왔는지 */
export type SourceKind = "profile" | "fact" | "draft" | "mapping" | "llm" | "none";

/** 칸 연결 대상: profile:<키> | fact:<회사 자료 이름> | section:<초안 칸 제목> | none */
export type MapTarget = string;

export type PlanItem = {
  key: string;
  /** fill: 넣을 수 있음, check: 확인 필요(값 없음·초과·보기 없음), skip: 건너뜀(비밀번호·파일·동의·지원 안 함) */
  action: "fill" | "check" | "skip";
  value: string | null;
  /** 패널에서 처음에 체크해 둘지 (이미 값이 있는 칸은 false) */
  selected: boolean;
  source: { kind: SourceKind; label: string; target: MapTarget | null };
  note: string | null;
  /** 값 글자 수 (긴 글 칸 표시용) */
  length: number | null;
  /** 값 안의 【확인 필요】 개수 */
  checks: number;
};

export type PlanTarget = { value: MapTarget; label: string; group: "회사 프로필" | "회사 자료" | "초안" };
