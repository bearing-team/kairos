// 기관 안내문의 날짜·시간 읽기 (순수). LLM은 원문을 옮기기만 하고 날짜는 여기서만 정한다.
// 안내문에 없거나 연도를 알 수 없거나 요일이 맞지 않으면 날짜를 비운다 (지어내지 않는다)

/** 공백·줄바꿈 차이를 없앤 글. 원문 비교와 날짜 찾기는 모두 이 글에서 한다 */
export const flatten = (s: string) => s.replace(/\s+/g, " ").trim();

type Issue = "year" | "weekday" | "invalid";
type Mention = { start: number; end: number; date: string | null; issue: Issue | null };

const WEEKDAYS = "일월화수목금토";
const DATE = new RegExp(
  [
    "(?<![\\d.\\-/])",
    "(?:",
    // 2026년 12월 8일 · 2026. 12. 8. · 2026-12-08 · '26.12.8
    "(?:(?<y4>20\\d{2})|['’]?(?<y2>[23]\\d))\\s*(?:년|[.\\-/])\\s*(?<m1>\\d{1,2})\\s*(?:월|[.\\-/])\\s*(?<d1>\\d{1,2})",
    "|",
    // 12월 8일 · 12. 8. · 12/8
    "(?<m2>1[0-2]|0?[1-9])\\s*(?:월|[./])\\s*(?<d2>\\d{1,2})",
    ")(?!\\d)\\s*(?:일(?!요일)|\\.)?",
    // (화) · (화요일) · 화요일
    "(?:\\s*[(（]\\s*(?<w1>[월화수목금토일])(?:요일)?(?=\\s*[)）,])\\s*[)）]?|\\s*(?<w2>[월화수목금토일])요일)?",
  ].join(""),
  "g",
);

const pad = (n: number) => String(n).padStart(2, "0");
const weekdayOf = (y: number, m: number, d: number) => WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
const isDate = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};

/** 글 안의 날짜들. 연도가 없으면 기간의 앞 날짜나 요일로 하나로 정해질 때만 채운다 */
function mentions(flat: string, thisYear: number): Mention[] {
  const found: (Mention & { year: number | null; month: number })[] = [];
  for (const match of flat.matchAll(DATE)) {
    const g = match.groups!;
    const [start, end] = [match.index, match.index + match[0].length];
    const [month, day] = [Number(g.m1 ?? g.m2), Number(g.d1 ?? g.d2)];
    const weekday = g.w1 ?? g.w2;
    const prev = found.at(-1);
    let year = g.y4 ? Number(g.y4) : g.y2 ? 2000 + Number(g.y2) : null;
    // "2026. 12. 20. ~ 1. 5." 뒤 날짜의 연도는 앞 날짜를 따른다
    if (year === null && prev?.year && /^\s*[~∼〜–]\s*$/.test(flat.slice(prev.end, start))) year = prev.year + (month < prev.month ? 1 : 0);
    // 같은 날짜의 요일은 이어지는 3년 동안 겹치지 않는다
    if (year === null && weekday) year = [thisYear - 1, thisYear, thisYear + 1].find((y) => isDate(y, month, day) && weekdayOf(y, month, day) === weekday) ?? null;

    const issue: Issue | null =
      year === null ? "year" : !isDate(year, month, day) ? "invalid" : weekday && weekdayOf(year, month, day) !== weekday ? "weekday" : null;
    found.push({ start, end, year, month, issue, date: issue ? null : `${year}-${pad(month)}-${pad(day)}` });
  }
  return found;
}

/** raw가 나오는 자리. "12. 1"이 "12. 10"의 일부로 잡히지 않게 앞뒤 숫자를 본다 */
function occurrences(flat: string, raw: string): number[] {
  const at: number[] = [];
  for (let i = flat.indexOf(raw); i >= 0; i = flat.indexOf(raw, i + 1)) {
    const cutFront = /^\d/.test(raw) && /\d/.test(flat[i - 1] ?? "");
    const cutBack = /\d$/.test(raw) && /\d/.test(flat[i + raw.length] ?? "");
    if (!cutFront && !cutBack) at.push(i);
  }
  return at;
}

/** 안내문에 그대로 있는 글만 남긴다 */
export function quoted(raw: string | null | undefined, notice: string): string | null {
  const v = flatten(raw ?? "");
  return v && occurrences(flatten(notice), v).length ? v : null;
}

export type ReadDate = { date: string | null; text: string | null; check: string | null };

const CHECK: Record<Issue | "many", string> = {
  year: "연도가 적혀 있지 않아 날짜를 비웠어요",
  weekday: "날짜와 요일이 맞지 않아 날짜를 비웠어요",
  invalid: "없는 날짜라 비웠어요",
  many: "날짜가 여러 개라 비웠어요",
};

/** 안내문에서 옮긴 날짜 글 → 날짜. 하나로 정할 수 없으면 원문만 (예: "12월 중") */
export function readDate(raw: string | null, notice: string, now: Date): ReadDate {
  const v = flatten(raw ?? "");
  if (!v) return { date: null, text: null, check: null };
  const flat = flatten(notice);
  const at = occurrences(flat, v);
  if (!at.length) return { date: null, text: null, check: "안내문에 없는 날짜라 뺐어요" };

  const all = mentions(flat, new Date(now.getTime() + 9 * 3600e3).getUTCFullYear());
  const hits = at.map((i) => all.filter((m) => m.start < i + v.length && m.end > i));
  const text = v.slice(0, 200);
  if (hits.some((h) => h.length > 1)) return { date: null, text, check: CHECK.many };
  const ms = hits.flat();
  if (!ms.length) return { date: null, text, check: null };
  const issue = ms.find((m) => m.issue)?.issue;
  if (issue) return { date: null, text, check: CHECK[issue] };
  return new Set(ms.map((m) => m.date)).size === 1 ? { date: ms[0].date, text: null, check: null } : { date: null, text, check: CHECK.many };
}

/** 안내문에서 옮긴 시간 글 → "14:00" (기간이면 시작 시각). 오전·오후를 알 수 없으면 비운다 */
export function readTime(raw: string | null, notice: string): { time: string | null; check: string | null } {
  const v = flatten(raw ?? "");
  if (!v) return { time: null, check: null };
  if (!quoted(v, notice)) return { time: null, check: "안내문에 없는 시간이라 뺐어요" };
  const m = v.match(/(오전|오후)?\s*(\d{1,2})\s*(?::\s*(\d{2})|시(?:\s*(\d{1,2})\s*분|\s*(반))?)/);
  const unclear = { time: null, check: `시간을 확인해 주세요 (${v.slice(0, 40)})` };
  if (!m) return unclear;
  const minute = m[5] ? 30 : Number(m[3] ?? m[4] ?? 0);
  let hour = Number(m[2]);
  if (m[1] === "오후" && hour < 12) hour += 12;
  else if (m[1] === "오전" && hour === 12) hour = 0;
  else if (!m[1] && hour >= 1 && hour < 8 && !/^0/.test(m[2])) return unclear;
  return hour > 23 || minute > 59 ? unclear : { time: `${pad(hour)}:${pad(minute)}`, check: null };
}
