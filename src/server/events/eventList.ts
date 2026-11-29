// 행사 모음 페이지 → 행사 후보. 저장하지 않는다 (사람이 고른 것만 importEvent.ts가 상세를 읽어 저장)
// server-only를 붙이지 않는다: 자동 수집(3단계)을 워커에서도 쓴다
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { parseHTML } from "linkedom";
import { kstDateString } from "@/lib/kst";
import { getLlm, llmConfigured, MODELS } from "@/server/llm";
import { EVENT_LIST_MAX, EVENT_LIST_SYSTEM, EventListSchema, eventListUserMessage, type EventList } from "@/server/prompts/event-list.v1";
import { canonicalLink } from "@/server/sources/boardList";
import { parseKstDate } from "@/server/sources/dates";
import { fetchHtml } from "@/server/sources/fetchPage";
import { assertRobotsAllowed } from "@/server/sources/robots";
import { cleanText } from "@/server/sources/text";
import { cleanEventUrl, isGoogleForm, readStructuredEvents } from "./eventPage";
import { llmError } from "./extract";

/** 목록의 한 줄. key는 다음 확인 때 같은 행사인지 보는 값(itemKeys). known은 구조화 데이터로 읽은 값(LLM이 읽은 값보다 먼저 쓴다) */
export type ListItem = { key: string; url: string; line: string; text: string; known: { title: string; startDate: string | null; endDate: string | null } | null };
export type EventCandidate = { url: string; title: string; startDate: string | null; endDate: string | null };

const ITEM_MAX = 400;
const FILE = /\.(hwp|hwpx|docx?|pdf|zip|xlsx?|jpe?g|png|ics)(\?|$)/i;

/** 태그 사이가 붙지 않게 한 줄로 */
const flat = (el: Element) => (cleanText(el.innerHTML.replace(/</g, " <")) ?? "").replace(/\s+/g, " ");

function linkOf(a: Element, pageUrl: string): string | null {
  const raw = a.getAttribute("href")?.trim() ?? "";
  if (!raw || raw.startsWith("#") || /^(javascript|mailto|tel):/i.test(raw)) return null;
  try {
    const href = canonicalLink(cleanEventUrl(new URL(raw, pageUrl).toString()));
    return FILE.test(href) || isGoogleForm(href) ? null : href;
  } catch {
    return null;
  }
}

/** 링크가 있는 칸(표 줄·카드)의 글자. 다른 링크가 같이 들어오기 직전까지만 올라간다 */
function cardText(a: Element, href: string, pageUrl: string): string {
  let el = a;
  for (let i = 0; i < 5; i++) {
    const up = el.parentElement;
    if (!up || up.tagName === "BODY") break;
    if ([...up.querySelectorAll("a[href]")].some((x) => ![href, null].includes(linkOf(x, pageUrl)))) break;
    el = up;
  }
  return flat(el).slice(0, 240);
}

export function readEventList(html: string, pageUrl: string): { title: string | null; items: ListItem[] } {
  const { document } = parseHTML(html);
  const self = canonicalLink(cleanEventUrl(pageUrl));
  const items = new Map<string, ListItem>();

  for (const e of readStructuredEvents(html, pageUrl, ITEM_MAX)) {
    if (!e.url || !e.title) continue;
    const url = canonicalLink(e.url);
    if (url === self || isGoogleForm(url) || items.has(url)) continue;
    const line = [e.title, [e.startDate, e.endDate].filter(Boolean).join(" ~ "), e.venue, e.organizer].filter(Boolean).join(" | ");
    items.set(url, { key: url, url, line, text: e.title, known: { title: e.title, startDate: e.startDate, endDate: e.endDate } });
  }

  for (const a of document.querySelectorAll("a[href]")) {
    const url = linkOf(a, pageUrl);
    if (!url || url === self) continue;
    const prev = items.get(url);
    if (prev?.known) continue;
    const text = (flat(a) || cleanText(a.querySelector("img[alt]")?.getAttribute("alt") ?? "") || cleanText(a.getAttribute("title") ?? "") || "").slice(0, 200);
    if (text.length < 4 || (prev && prev.text.length >= text.length)) continue;
    const card = cardText(a, url, pageUrl);
    items.set(url, { key: url, url, text, line: card && card !== text ? `${text} || ${card}` : text, known: null });
  }
  return { title: cleanText(document.querySelector("title")?.textContent ?? ""), items: itemKeys([...items.values()]).slice(0, ITEM_MAX) };
}

/**
 * 목록 페이지가 상세 주소에 자기 검색 조건을 붙이면(코엑스: search_start_date=오늘) 같은 행사의 주소가 날마다 바뀐다.
 * 같은 폴더에 경로가 서로 다른 행사가 5개 이상이고 모두 같은 값을 가진 쿼리면 행사를 가리키는 값이 아니므로 key에서 뺀다.
 * (?idx=12처럼 경로가 같고 쿼리로 구분하는 사이트는 그대로 둔다)
 */
export function itemKeys(items: ListItem[]): ListItem[] {
  const groups = new Map<string, URL[]>();
  const dir = (u: URL) => u.origin + u.pathname.replace(/[^/]*\/?$/, "");
  for (const i of items) {
    const u = new URL(i.url);
    groups.set(dir(u), [...(groups.get(dir(u)) ?? []), u]);
  }
  return items.map((i) => {
    const u = new URL(i.url);
    // 검색 조건이 붙은 주소끼리만 본다 (같은 폴더의 메뉴 링크에는 안 붙어 있다)
    const group = groups.get(dir(u))!.filter((x) => x.search);
    if (!u.search || group.length < 5 || new Set(group.map((x) => x.pathname)).size !== group.length) return i;
    for (const [k, v] of [...u.searchParams]) if (group.every((x) => x.searchParams.get(k) === v)) u.searchParams.delete(k);
    return { ...i, key: u.toString() };
  });
}

const squash = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** LLM이 읽은 날짜가 그 줄에 실제로 있을 때만 쓴다 (연도와 "12.05"·"12월 5일"·"12-05") */
export function dateInLine(value: string | null, line: string): string | null {
  const d = value ? parseKstDate(value) : null;
  if (!d) return null;
  const ymd = kstDateString(d);
  const [y, m, day] = ymd.split("-");
  const md = new RegExp(`(^|\\D)0?${Number(m)}\\s*(월|[./-])\\s*0?${Number(day)}(\\D|$)`);
  return line.includes(y) && md.test(line) ? ymd : null;
}

/** LLM이 고른 번호 → 후보. 번호 밖 값·겹친 번호는 버리고, 제목·날짜는 그 줄과 다시 맞춘다. 끝난 행사는 뺀다 */
export function toCandidates(items: ListItem[], picks: EventList["picks"] | null, today: string): { candidates: EventCandidate[]; ended: number } {
  const candidates: EventCandidate[] = [];
  let ended = 0;
  const used = new Set<number>();
  // LLM을 못 쓰면 구조화 데이터로 읽은 행사만
  const rows = picks ?? items.flatMap((i, n) => (i.known ? [{ n: n + 1, title: i.text, startDate: null, endDate: null }] : []));
  for (const p of rows) {
    const item = items[p.n - 1];
    if (!item || used.has(p.n)) continue;
    used.add(p.n);
    const startDate = item.known ? item.known.startDate : dateInLine(p.startDate, item.line);
    const endDate = item.known ? item.known.endDate : dateInLine(p.endDate, item.line);
    // 마지막 날이 있다는데 확인하지 못했으면 끝났다고 보지 않는다
    const last = endDate ?? (item.known || !p.endDate ? startDate : null);
    if (last && last < today) {
      ended++;
      continue;
    }
    const title = item.known?.title ?? (squash(p.title) && squash(item.line).includes(squash(p.title)) ? p.title.trim() : item.text);
    candidates.push({ url: item.url, title: title.slice(0, 300), startDate, endDate: startDate && endDate && endDate > startDate ? endDate : null });
  }
  return { candidates: candidates.slice(0, EVENT_LIST_MAX), ended };
}

/** 매일 확인용: 후보와, 이번에 판단이 끝난 줄의 key. LLM이 개수 한도까지 골랐으면 마지막으로 고른 줄 뒤는 아직 못 본 것으로 남긴다 */
export function planCheck(items: ListItem[], picks: EventList["picks"], today: string): { todo: EventCandidate[]; settled: string[]; ended: number } {
  const valid = picks.filter((p) => items[p.n - 1]).sort((a, b) => a.n - b.n);
  const used = valid.slice(0, EVENT_LIST_MAX);
  const seen = valid.length >= EVENT_LIST_MAX ? items.slice(0, used[used.length - 1].n) : items;
  const { candidates, ended } = toCandidates(items, used, today);
  const open = new Set(candidates.map((c) => c.url));
  return { todo: candidates, settled: seen.filter((i) => !open.has(i.url)).map((i) => i.key), ended };
}

/** 목록 페이지를 열어 후보 줄까지. robots.txt를 따른다. url은 cleanEventUrl()을 거친 값 */
export async function loadEventList(url: string): Promise<{ url: string; title: string | null; items: ListItem[] }> {
  if (isGoogleForm(url)) throw new Error("구글폼은 행사 목록이 아니에요. 행사 목록이 보이는 주소를 넣어 주세요");
  await assertRobotsAllowed(url);
  const res = await fetchHtml(url);
  if (res.url !== url) await assertRobotsAllowed(res.url);
  return { url: res.url, ...readEventList(res.html, res.url) };
}

/** 줄에서 회사가 갈 만한 행사를 LLM으로 고른다. 실패하면 사람이 읽을 수 있는 Error */
export async function pickEvents(page: { url: string; title: string | null }, items: ListItem[]): Promise<EventList["picks"]> {
  try {
    const response = await getLlm().messages.parse({
      model: MODELS.extract(),
      max_tokens: 16000,
      output_config: { effort: "low", format: zodOutputFormat(EventListSchema) },
      system: EVENT_LIST_SYSTEM,
      messages: [{ role: "user", content: eventListUserMessage(page, items.map((i) => i.line)) }],
    });
    if (response.stop_reason === "refusal" || !response.parsed_output) throw new Error("no output");
    return response.parsed_output.picks;
  } catch (e) {
    throw new Error(llmError(e));
  }
}

export type EventListResult = { title: string | null; candidates: EventCandidate[]; ended: number; notes: string[] };

/** 화면에서 한 번 찾을 때. LLM을 못 쓰면 구조화 데이터로 읽은 행사만 보여 준다 */
export async function findEvents(url: string, now = new Date()): Promise<EventListResult> {
  const page = await loadEventList(url);
  const { title, items } = page;
  const hasKnown = items.some((i) => i.known);

  const notes: string[] = [];
  let picks: EventList["picks"] | null = null;
  if (items.length && !llmConfigured()) {
    if (!hasKnown) throw new Error("ANTHROPIC_API_KEY가 없어 이 페이지에서 행사를 고를 수 없어요");
    notes.push("ANTHROPIC_API_KEY가 없어 회사와 상관없는 행사도 같이 보여요.");
  } else if (items.length) {
    try {
      picks = await pickEvents(page, items);
    } catch (e) {
      const message = e instanceof Error ? e.message : "자동 정리 중 오류가 났어요";
      if (!hasKnown) throw new Error(`${message}. 잠시 뒤 다시 해 주세요`);
      notes.push(`${message}. 회사와 상관없는 행사도 같이 보여요.`);
    }
  }

  const { candidates, ended } = toCandidates(items, picks, kstDateString(now));
  if (ended) notes.push(`이미 끝난 행사 ${ended}개는 뺐어요.`);
  if (candidates.length === EVENT_LIST_MAX) notes.push(`한 번에 ${EVENT_LIST_MAX}개까지만 보여요.`);
  return { title, candidates, ended, notes };
}
