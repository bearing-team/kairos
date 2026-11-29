// 행사 페이지 읽기: JSON-LD(schema.org Event) → 본문·신청 링크. 네트워크 없이 테스트할 수 있게 HTML만 받는다
// server-only를 붙이지 않는다: 자동 수집(3단계)을 워커에서도 쓴다
import { parseHTML } from "linkedom";
import { kstDateString } from "@/lib/kst";
import { normalizeRegion } from "@/lib/region";
import { parseKstDate } from "@/server/sources/dates";
import { normalizeUrl, readPage } from "@/server/sources/fetchPage";
import { cleanText } from "@/server/sources/text";

export type StructuredEvent = {
  title: string | null;
  organizer: string | null;
  startDate: string | null; // YYYY-MM-DD (KST)
  endDate: string | null; // 하루면 null
  venue: string | null;
  region: string | null;
  summary: string | null;
  url: string | null; // 행사 페이지 주소 (목록 페이지에서 상세로 갈 때)
};

export type EventPage = { title: string | null; text: string; links: { text: string; href: string }[]; structured: StructuredEvent[] };

const TRACKING = /^(utm_.+|gad_.+|gclid|gbraid|wbraid|fbclid|igshid|msclkid|n_media|n_query|n_rank|n_ad.*)$/i;

/** 행사 주소 정리: http(s)만, 해시와 광고 추적 값을 뺀다 */
export function cleanEventUrl(input: string): string {
  const u = new URL(normalizeUrl(input));
  for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
  return u.toString();
}

/** 구글폼은 로그인을 요구하는 일이 많고 신청 화면이라 열지 않는다 */
export function isGoogleForm(url: string): boolean {
  try {
    const u = new URL(url);
    return u.hostname === "forms.gle" || (u.hostname === "docs.google.com" && u.pathname.startsWith("/forms/"));
  } catch {
    return false;
  }
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const str = (v: unknown) => (typeof v === "string" ? cleanText(v) : null);
const joined = (parts: (string | null)[], sep: string) => [...new Set(parts.filter((p): p is string => !!p))].join(sep) || null;

/** ISO 날짜·시각 → KST 날짜. 시간대가 적혀 있으면 KST로 바꾸고, 없으면 적힌 날짜 그대로 */
export function isoToKstDay(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (/T.*(Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : kstDateString(d);
  }
  const d = parseKstDate(s);
  return d ? kstDateString(d) : null;
}

function place(v: unknown): { venue: string | null; region: string | null } {
  const venues: (string | null)[] = [];
  let region: string | null = null;
  for (const p of list(v)) {
    if (typeof p === "string") venues.push(str(p));
    if (!isObj(p)) continue;
    if (list(p["@type"]).some((t) => typeof t === "string" && t.endsWith("VirtualLocation"))) {
      venues.push("온라인");
      continue;
    }
    const a = isObj(p.address) ? p.address : null;
    const address = a ? joined([str(a.addressRegion), str(a.addressLocality), str(a.streetAddress)], " ") : str(p.address);
    venues.push(joined([str(p.name), address], ", "));
    region ??= normalizeRegion(a ? (str(a.addressRegion) ?? str(a.addressLocality)) : address?.split(/\s/)[0]);
  }
  return { venue: joined(venues, " / "), region };
}

function findEvents(node: unknown, out: Obj[], depth = 0) {
  if (depth > 6) return;
  if (Array.isArray(node)) {
    for (const n of node) findEvents(n, out, depth + 1);
    return;
  }
  if (!isObj(node)) return;
  // Event, BusinessEvent, https://schema.org/Event … (EventSeries·EventVenue는 제외)
  if (list(node["@type"]).some((t) => typeof t === "string" && /Event$/.test(t))) out.push(node);
  else for (const k of ["@graph", "mainEntity", "itemListElement", "item"]) findEvents(node[k], out, depth + 1);
}

/** JSON-LD의 주소 → http(s) 절대 주소. 추적 값은 뺀다 */
function eventUrl(v: unknown, pageUrl: string): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  try {
    return cleanEventUrl(new URL(v, pageUrl).toString());
  } catch {
    return null;
  }
}

export function readStructuredEvents(html: string, pageUrl: string, max = 20): StructuredEvent[] {
  const { document } = parseHTML(html);
  const found: Obj[] = [];
  for (const el of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      findEvents(JSON.parse(el.textContent ?? ""), found);
    } catch {
      // 깨진 JSON-LD는 건너뛴다 (본문으로 계속)
    }
  }
  return found.slice(0, max).map((e) => {
    const startDate = isoToKstDay(e.startDate);
    const endDate = isoToKstDay(e.endDate);
    return {
      title: str(e.name),
      organizer: joined(list(e.organizer).map((o) => (isObj(o) ? str(o.name) : str(o))), ", "),
      startDate,
      endDate: startDate && endDate && endDate > startDate ? endDate : null,
      ...place(e.location),
      summary: str(e.description),
      url: eventUrl(e.url, pageUrl) ?? eventUrl(e["@id"], pageUrl),
    };
  });
}

const APPLY = /신청|접수|등록|참가|예매|티켓|regist|apply|ticket|forms\.gle|docs\.google\.com\/forms/i;

export function readEventPage(html: string, url: string): EventPage {
  const structured = readStructuredEvents(html, url);
  const { document } = parseHTML(html);
  const description = cleanText(
    document.querySelector('meta[name="description"]')?.getAttribute("content") ?? document.querySelector('meta[property="og:description"]')?.getAttribute("content"),
  );
  const links = new Map<string, string>();
  for (const a of document.querySelectorAll("a[href]")) {
    const text = cleanText(a.textContent ?? "") ?? "";
    const href = a.getAttribute("href") ?? "";
    if (!APPLY.test(text + href)) continue;
    try {
      const abs = new URL(href, url);
      if (/^https?:$/.test(abs.protocol) && !links.has(abs.toString())) links.set(abs.toString(), text.slice(0, 120));
    } catch {}
  }
  const page = readPage(html, url);
  return {
    title: page.title,
    text: [description, page.text].filter(Boolean).join("\n\n"),
    links: [...links].slice(0, 40).map(([href, text]) => ({ text, href })),
    structured,
  };
}
