// 값을 칸 형식에 맞추기 (코드만). 맞출 수 없으면 null → 확인 필요. 값을 지어내지 않는다
import type { WebField } from "./types";

/** 보기 비교용: 공백·문장부호·대소문자 무시 */
export const norm = (s: string) =>
  s
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\s·・.,()（）\[\]「」'"‘’“”_\-–—/]/g, "");

/** 보기 중 같은 글자 하나 (정규화한 뒤 같을 때만) */
export function pickOption(value: string, options: string[]): string | null {
  const v = norm(value);
  if (!v) return null;
  return options.find((o) => norm(o) === v) ?? null;
}

/** 숫자가 들어가는 구간 보기 ("5인 미만", "5~9명", "10명 이상 50명 미만", "300인 이상") */
export function pickRange(n: number, options: string[]): string | null {
  const hits = options.filter((o) => {
    const t = o.replace(/,/g, "");
    const range = t.match(/(\d+)\s*[~∼\-]\s*(\d+)/);
    if (range) return n >= Number(range[1]) && n <= Number(range[2]);
    const lo = t.match(/(\d+)\s*(?:인|명|개)?\s*이상/);
    const hiLt = t.match(/(\d+)\s*(?:인|명|개)?\s*미만/);
    const hiLe = t.match(/(\d+)\s*(?:인|명|개)?\s*이하/);
    const loGt = t.match(/(\d+)\s*(?:인|명|개)?\s*초과/);
    if (!lo && !hiLt && !hiLe && !loGt) return false;
    if (lo && n < Number(lo[1])) return false;
    if (loGt && n <= Number(loGt[1])) return false;
    if (hiLt && n >= Number(hiLt[1])) return false;
    if (hiLe && n > Number(hiLe[1])) return false;
    return true;
  });
  return hits.length === 1 ? hits[0] : null;
}

/** YYYY-MM-DD → 칸이 원하는 모양 (date 칸, placeholder "YYYY.MM.DD"·"YYYYMMDD" 등) */
export function formatDate(iso: string, f: Pick<WebField, "kind" | "placeholder" | "maxLength">): string | null {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const [, y, mo, d] = m;
  if (f.kind === "date") return iso;
  const p = (f.placeholder ?? "").toUpperCase();
  if (/YYYY\.MM\.DD/.test(p)) return `${y}.${mo}.${d}`;
  if (/YYYY\/MM\/DD/.test(p)) return `${y}/${mo}/${d}`;
  if (/YYYYMMDD/.test(p) || f.maxLength === 8) return `${y}${mo}${d}`;
  if (/YYYY년/.test(p)) return `${y}년 ${Number(mo)}월 ${Number(d)}일`;
  return iso;
}

/** "3억 2천만 원", "320,000,000원", "3.2억", "5천만원" → 원. 어림값("약", "이상", "~")이면 null */
export function parseWon(text: string): number | null {
  const t = text.replace(/,/g, "").replace(/\s+/g, "");
  if (!t || /약|이상|이하|미만|초과|~|내외|정도|추정|예정/.test(t)) return null;
  if (/^\d+(\.\d+)?원?$/.test(t)) return Number(t.replace("원", ""));
  const unitRe = /(\d+(?:\.\d+)?)(조|억|천만|백만|만|천)?/g;
  const mult: Record<string, number> = { 조: 1e12, 억: 1e8, 천만: 1e7, 백만: 1e6, 만: 1e4, 천: 1e3 };
  let total = 0;
  let matched = "";
  for (const m of t.matchAll(unitRe)) {
    if (!m[2] && m.index + m[0].length < t.replace(/원$/, "").length) return null; // 단위 없는 숫자가 가운데
    total += Number(m[1]) * (m[2] ? mult[m[2]] : 1);
    matched += m[0];
  }
  if (matched !== t.replace(/원$/, "")) return null;
  return total || (/^0/.test(t) ? 0 : null);
}

const UNIT_WON: Record<string, number> = { 원: 1, 천원: 1e3, 만원: 1e4, 백만원: 1e6, 천만원: 1e7, 억원: 1e8, 억: 1e8 };

/** 금액 글자를 칸 단위(억원·만원 등) 숫자로. 단위를 모르거나 못 읽으면 null */
export function amountInUnit(text: string, unit: string | null): string | null {
  if (!unit || !(unit in UNIT_WON)) return null;
  const won = parseWon(text);
  if (won === null) return null;
  const v = won / UNIT_WON[unit];
  return String(Math.round(v * 100) / 100);
}

/** 사람 수 같은 정수: "12명", "12" → "12". 아니면 null */
export function plainInt(text: string): string | null {
  const m = text.replace(/,/g, "").trim().match(/^(\d+)\s*(명|인|개|건)?$/);
  return m ? m[1] : null;
}

/** 사업자등록번호 등 숫자 묶음: 칸이 숫자만 받으면(maxlength=숫자 개수) 하이픈을 뺀다 */
export function digitsIfShort(value: string, f: Pick<WebField, "maxLength">): string {
  const digits = value.replace(/\D/g, "");
  return f.maxLength && f.maxLength === digits.length && value.length > f.maxLength ? digits : value;
}

/** 공백 포함 글자 수 (needsCheck.charCount와 같은 기준) */
export const chars = (s: string) => [...s.replace(/\r/g, "")].length;

/** 연쇄 선택 값 나누기: "정보통신 › 소프트웨어 › AI" */
export const splitCascade = (s: string) =>
  s
    .split(/\s*(?:›|>|»|\/|→)\s*/)
    .map((x) => x.trim())
    .filter(Boolean);
