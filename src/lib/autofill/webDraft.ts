// 신청 사이트 칸으로 만든 초안(templateSource="web")의 칸 정보. DraftSection.field에 저장한다 (서버·화면 공용, 순수)
import type { InputKind, WebField } from "./types";

export type WebFieldMeta = {
  kind: "web";
  /** 단계 이름 ("STEP 2 비즈니스 정보") */
  step: string;
  input: InputKind;
  required: boolean;
  unit: string | null;
  /** 고르기 칸 보기 (연쇄 선택은 첫 단계 보기만 안다) */
  options: string[];
  multi: boolean;
  /** 연쇄 선택 단계 수 (아니면 1) */
  levels: number;
  placeholder: string | null;
};

export const isWebMeta = (v: unknown): v is WebFieldMeta => !!v && typeof v === "object" && (v as { kind?: unknown }).kind === "web";

/** 고르기 칸인지 (보기가 있는 select·라디오·체크박스) */
export const isWebChoice = (m: WebFieldMeta) => m.input === "select" || m.input === "radio" || m.input === "checkbox";

/** 긴 글 칸: 초안 섹션처럼 쓴다 (나머지는 칸 채우기처럼 한 번에) */
export const isWebLong = (m: WebFieldMeta, limitChars: number | null) => !isWebChoice(m) && (m.input === "textarea" || (limitChars ?? 0) >= 200);

export const INPUT_LABEL: Record<InputKind, string> = {
  text: "짧은 글",
  textarea: "긴 글",
  number: "숫자",
  date: "날짜",
  tel: "전화",
  email: "이메일",
  select: "고르기",
  radio: "하나 고르기",
  checkbox: "여러 개 고르기",
  agree: "동의",
  file: "파일",
  password: "비밀번호",
  unsupported: "지원 안 함",
};

/** 칸 설명 한 줄: "긴 글 · 100자 · 필수" */
export function webFieldLine(m: WebFieldMeta, limitChars: number | null): string {
  return [m.levels > 1 ? `고르기 ${m.levels}단` : INPUT_LABEL[m.input], limitChars ? `${limitChars}자` : null, m.unit ? `단위 ${m.unit}` : null, m.required ? "필수" : null].filter(Boolean).join(" · ");
}

export type WebSectionPlan = { key: string; title: string; limitChars: number | null; field: WebFieldMeta; fieldKeys: string[] };
export type WebImportPlan = { sections: WebSectionPlan[]; files: { name: string; required: boolean }[]; agreeCount: number; skipped: number };

const keyPart = (s: string) => s.replace(/[\s*•:：()（）]/g, "").toLowerCase().slice(0, 60);

/** 화면 칸 → 초안 칸 묶기: 연쇄 select는 하나로, 파일은 제출 서류로, 동의·비밀번호·지원 안 함은 빼기 */
export function groupWebFields(step: string, fields: WebField[]): WebImportPlan {
  const sections: WebSectionPlan[] = [];
  const files: { name: string; required: boolean }[] = [];
  const used = new Set<string>();
  let agreeCount = 0;
  let skipped = 0;
  const seenGroups = new Set<string>();
  for (const f of fields) {
    if (f.kind === "agree") {
      agreeCount++;
      continue;
    }
    if (f.kind === "password" || f.kind === "unsupported") {
      skipped++;
      continue;
    }
    if (f.kind === "file") {
      if (!files.some((x) => x.name === f.label)) files.push({ name: f.label, required: f.required });
      continue;
    }
    if (f.group) {
      if (seenGroups.has(f.group)) continue;
      seenGroups.add(f.group);
    }
    const members = f.group ? fields.filter((x) => x.group === f.group) : [f];
    let key = `web:${keyPart(step)}:${keyPart(f.label)}`;
    for (let n = 2; used.has(key); n++) key = `web:${keyPart(step)}:${keyPart(f.label)}#${n}`;
    used.add(key);
    sections.push({
      key,
      title: f.label,
      limitChars: f.maxLength,
      fieldKeys: members.map((m) => m.key),
      field: {
        kind: "web",
        step,
        input: f.kind,
        required: members.some((m) => m.required),
        unit: f.unit,
        options: f.options,
        multi: f.multi,
        levels: members.length,
        placeholder: f.placeholder,
      },
    });
  }
  return { sections, files, agreeCount, skipped };
}
