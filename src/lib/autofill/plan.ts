// 칸마다 넣을 값 정하기 (순수 함수). 순서: 저장한 연결 → 규칙 사전 → 초안 칸 → (서버가 붙인) LLM 연결
// 값은 회사 정보·초안에 있는 것만. 형식을 맞출 수 없으면 비우고 확인 필요 (지어내지 않는다)
import { amountInUnit, chars, digitsIfShort, formatDate, norm, pickOption, pickRange, plainInt, splitCascade } from "./format";
import { labelKey, matchProfileKey, PROFILE_RULES, profileValue, ruleOf, type ProfileKey, type ProfileValues } from "./profileKeys";
import type { MapTarget, PlanItem, PlanTarget, SourceKind, WebField } from "./types";

export type PlanSection = { title: string; content: string };
export type PlanInput = {
  fields: WebField[];
  profile: ProfileValues;
  /** 고른 지원의 최신 초안 칸 (없으면 빈 배열) */
  sections: PlanSection[];
  /** 이 회사가 이 사이트에서 고쳐 둔 연결: labelKey → 대상 */
  mappings: Record<string, MapTarget>;
  /** LLM이 고른 연결: 칸 key → 대상 */
  llm?: Record<string, MapTarget>;
};

const CHECK_RE = /【\s*확인\s*필요[^】]*】/g;
const SKIP_NOTE: Partial<Record<WebField["kind"], string>> = {
  password: "비밀번호 칸은 건드리지 않아요",
  file: "파일은 사이트에서 직접 올려 주세요",
  agree: "동의는 직접 읽고 체크해 주세요",
  unsupported: "이 칸은 아직 채울 수 없어요",
};
const CHOICE = new Set(["select", "radio", "checkbox"]);
const isLong = (f: WebField) => f.kind === "textarea" || (f.maxLength ?? 0) >= 200;

export function planTargets(profile: ProfileValues, sections: PlanSection[]): PlanTarget[] {
  const factRules = PROFILE_RULES.filter((r) => r.fact);
  return [
    ...PROFILE_RULES.filter((r) => !r.fact).map((r) => ({ value: `profile:${r.key}`, label: r.label, group: "회사 프로필" as const })),
    ...profile.facts.map((f) => ({ value: `fact:${f.label}`, label: f.label, group: "회사 자료" as const })),
    ...factRules.filter((r) => !profile.facts.some((f) => r.fact!.test(labelKey(f.label)))).map((r) => ({ value: `profile:${r.key}`, label: r.label, group: "회사 자료" as const })),
    ...sections.map((s) => ({ value: `section:${s.title}`, label: s.title, group: "초안" as const })),
  ];
}

/** 칸 이름과 제목이 같은(또는 한쪽이 다른 쪽을 품는) 초안 칸 하나 */
export function matchSection(label: string, sections: PlanSection[]): PlanSection | null {
  const l = norm(label);
  if (!l) return null;
  const exact = sections.filter((s) => norm(s.title) === l);
  if (exact.length) return exact[0];
  const near = sections.filter((s) => {
    const t = norm(s.title);
    return t.length >= 3 && l.length >= 3 && (t.includes(l) || l.includes(t));
  });
  return near.length === 1 ? near[0] : null;
}

type Resolved = { raw: string | null; kind: SourceKind; label: string; target: MapTarget | null; profileKey: ProfileKey | null; missing?: string };

function resolveTarget(target: MapTarget, input: PlanInput, kind: SourceKind): Resolved | null {
  if (target.startsWith("profile:")) {
    const key = target.slice(8) as ProfileKey;
    if (!ruleOf(key)) return null;
    const v = profileValue(input.profile, key);
    return { raw: v.value, kind: kind === "mapping" || kind === "llm" ? kind : v.from, label: `${v.from === "fact" ? "회사 자료" : "회사 프로필"} · ${v.label}`, target, profileKey: key, missing: v.value ? undefined : `${v.from === "fact" ? "회사 자료" : "회사 프로필"}에 ‘${v.label}’ 값이 없어요` };
  }
  if (target.startsWith("fact:")) {
    const label = target.slice(5);
    const fact = input.profile.facts.find((f) => f.label === label);
    return { raw: fact?.value ?? null, kind: kind === "mapping" || kind === "llm" ? kind : "fact", label: `회사 자료 · ${label}`, target, profileKey: null, missing: fact ? undefined : `회사 자료에 ‘${label}’ 항목이 없어요` };
  }
  if (target.startsWith("section:")) {
    const title = target.slice(8);
    const s = input.sections.find((x) => x.title === title);
    const content = s?.content.trim() || null;
    return { raw: content, kind: kind === "mapping" || kind === "llm" ? kind : "draft", label: `초안 · ${title}`, target, profileKey: null, missing: s ? (content ? undefined : "초안의 이 칸이 비어 있어요") : "지금 초안에 이 칸이 없어요" };
  }
  return null;
}

function resolve(f: WebField, input: PlanInput): Resolved | "none" | null {
  const saved = input.mappings[labelKey(f.label)];
  if (saved === "none") return "none";
  if (saved) {
    const r = resolveTarget(saved, input, "mapping");
    if (r) return r;
  }
  const key = matchProfileKey(f.label);
  const rule = key ? ruleOf(key) : null;
  const section = matchSection(f.label, input.sections);
  if (key && !rule?.narrative && !(isLong(f) && section)) {
    // 회사 정보에 값이 없으면 같은 이름의 초안 칸 (사람이 초안 화면에서 적어 둔 값)
    const p = resolveTarget(`profile:${key}`, input, "profile");
    if (p?.raw || !section) return p;
    const d = resolveTarget(`section:${section.title}`, input, "draft");
    return d?.raw ? d : p;
  }
  if (section) return resolveTarget(`section:${section.title}`, input, "draft");
  if (key) return resolveTarget(`profile:${key}`, input, "profile");
  const llm = input.llm?.[f.key];
  if (llm && llm !== "none") return resolveTarget(llm, input, "llm");
  return null;
}

/** 값을 칸 형식으로. 못 맞추면 { value: null, note } */
function shape(f: WebField, raw: string, r: Resolved): { value: string | null; note: string | null } {
  const key = r.profileKey;
  if (CHOICE.has(f.kind)) {
    if (f.group) {
      const parts = splitCascade(raw);
      const part = parts[f.level];
      if (!part) return { value: null, note: "초안에 이 단계 값이 없어요" };
      if (f.level > 0 && !f.options.length) return { value: part, note: "앞 칸을 고른 뒤 보기에서 같은 글자를 찾아요" };
      const hit = pickOption(part, f.options);
      return hit ? { value: hit, note: null } : { value: null, note: `보기에 ‘${part}’와 같은 글자가 없어요` };
    }
    if (key === "headcount") {
      const n = Number(plainInt(raw));
      const hit = Number.isFinite(n) ? (pickOption(raw, f.options) ?? pickRange(n, f.options)) : null;
      return hit ? { value: hit, note: null } : { value: null, note: `직원 수 ${raw}에 맞는 보기를 찾지 못했어요` };
    }
    if (f.multi) {
      const parts = raw.split(/\s*[,，、]\s*/).filter(Boolean);
      const hits = parts.map((p) => pickOption(p, f.options));
      if (!parts.length || hits.some((h) => !h)) return { value: null, note: "보기에 같은 글자가 없는 값이 있어요" };
      return { value: hits.join(", "), note: null };
    }
    const hit = pickOption(raw, f.options);
    return hit ? { value: hit, note: null } : { value: null, note: `보기에 ‘${raw.slice(0, 30)}’와 같은 글자가 없어요` };
  }
  if (key === "foundedAt") {
    if (/년도|연도/.test(f.label) || /^Y{4}$/i.test(f.placeholder ?? "") || f.maxLength === 4) return { value: raw.slice(0, 4), note: null };
    const d = formatDate(raw, f);
    return d ? { value: d, note: null } : { value: null, note: "날짜 형식을 맞추지 못했어요" };
  }
  if (key === "headcount" || (f.kind === "number" && !f.unit)) {
    const n = plainInt(raw);
    return n ? { value: n, note: null } : { value: null, note: `숫자로 바꿀 수 없는 값이에요 (‘${raw.slice(0, 30)}’)` };
  }
  if (f.unit && /원|억/.test(f.unit)) {
    const v = amountInUnit(raw, f.unit);
    return v ? { value: v, note: null } : { value: null, note: `${f.unit} 단위 숫자로 바꿀 수 없는 값이에요 (‘${raw.slice(0, 30)}’)` };
  }
  if (key === "bizRegNo" || key === "corpRegNo") return { value: digitsIfShort(raw, f), note: null };
  return { value: raw, note: null };
}

export function planFields(input: PlanInput): PlanItem[] {
  return input.fields.map((f): PlanItem => {
    const base = { key: f.key, length: null, checks: 0 };
    const skip = SKIP_NOTE[f.kind];
    if (skip) return { ...base, action: "skip", value: null, selected: false, source: { kind: "none", label: "건너뜀", target: null }, note: skip };
    const r = resolve(f, input);
    if (r === "none") return { ...base, action: "skip", value: null, selected: false, source: { kind: "mapping", label: "채우지 않음", target: "none" }, note: "이 사이트에서 채우지 않기로 했어요" };
    if (!r) return { ...base, action: "check", value: null, selected: false, source: { kind: "none", label: "확인 필요", target: null }, note: "넣을 값을 찾지 못했어요" };
    const source = { kind: r.kind, label: r.label, target: r.target };
    if (!r.raw) return { ...base, action: "check", value: null, selected: false, source, note: r.missing ?? "값이 없어요" };
    const { value, note } = shape(f, r.raw, r);
    if (!value) return { ...base, action: "check", value: null, selected: false, source, note };
    const length = chars(value);
    const checks = (value.match(CHECK_RE) ?? []).length;
    if (f.maxLength && length > f.maxLength) return { ...base, action: "check", value, selected: false, length, checks, source, note: `${length}/${f.maxLength}자 — 제한을 넘어요. Kairos에서 줄여 주세요` };
    return {
      key: f.key,
      action: "fill",
      value,
      selected: !f.hasValue,
      source,
      length,
      checks,
      note: f.hasValue ? "이미 값이 있어 건너뛰어요 · 체크하면 바꿔요" : (note ?? (checks ? `확인 필요 ${checks}곳 — 제출 전에 고쳐 주세요` : null)),
    };
  });
}

/** LLM에 물어볼 칸: 규칙·연결·초안으로 못 정했고 건너뛰는 칸이 아닌 것 */
export function unresolvedFields(input: PlanInput, items: PlanItem[]): WebField[] {
  return input.fields.filter((_f, i) => items[i].source.kind === "none" && items[i].action === "check");
}
