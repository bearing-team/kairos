import { parseHTML } from "linkedom";
import { cleanText } from "./text";

export type ListLink = { href: string; text: string; context: string };
export type ListPage = { url: string; title: string | null; links: ListLink[]; scriptRows: number; linkRows: number };

const FILE = /\.(hwp|hwpx|docx?|pdf|zip|xlsx?|jpe?g|png)(\?|$)|download|fileDown|atchFile/i;
const SESSION = /;jsessionid=[^?#]*/i;

/** 게시판 글 주소 비교용: 해시·세션 ID 제거 */
export function canonicalLink(href: string): string {
  const u = new URL(href);
  u.hash = "";
  u.pathname = u.pathname.replace(SESSION, "");
  return u.toString();
}

/**
 * 게시판 목록 HTML → 글 후보 링크 (주소·글자·그 줄의 글자).
 * 그 줄(tr/li)의 글자에는 접수 기간·마감 표시가 같이 있어 LLM이 고를 때 쓴다.
 * scriptRows: 링크 없이 onclick·"#"으로만 여는 줄 수, linkRows: 글 주소 링크가 있는 표 줄 수 (스크립트 게시판 판별용.
 * 메뉴 li는 링크가 많아 섞이므로 linkRows는 표(tbody tr)만 센다)
 */
export function readListPage(html: string, pageUrl: string): ListPage {
  const { document } = parseHTML(html);
  const title = cleanText(document.querySelector("title")?.textContent ?? "");
  const self = canonicalLink(pageUrl);
  const seen = new Map<string, ListLink>();

  for (const a of document.querySelectorAll("a[href]")) {
    const raw = a.getAttribute("href") ?? "";
    if (!raw || raw.startsWith("#") || /^(javascript|mailto|tel):/i.test(raw)) continue;
    let href: string;
    try {
      href = canonicalLink(new URL(raw, pageUrl).toString());
    } catch {
      continue;
    }
    if (!/^https?:/.test(href) || href === self || FILE.test(href)) continue;
    const text = (cleanText(a.textContent ?? "") ?? cleanText(a.getAttribute("title") ?? "") ?? "").replace(/\s+/g, " ");
    if (text.length < 4) continue;
    const row = a.closest("tr") ?? a.closest("li");
    const context = row ? (cleanText(row.textContent ?? "") ?? "").replace(/\s+/g, " ").slice(0, 240) : "";
    const prev = seen.get(href);
    // 같은 글에 링크가 여럿이면 글자가 긴 쪽 (아이콘 링크보다 제목 링크)
    if (!prev || text.length > prev.text.length) seen.set(href, { href, text: text.slice(0, 200), context });
  }

  let scriptRows = 0;
  let linkRows = 0;
  for (const row of document.querySelectorAll("tbody tr, li")) {
    if (row.tagName === "LI" && row.querySelector("ul, ol")) continue; // 하위 메뉴를 품은 메뉴 항목
    const text = (cleanText(row.textContent ?? "") ?? "").replace(/\s+/g, " ");
    if (text.length < 10) continue;
    const anchors = [...row.querySelectorAll("a")];
    const hasRealLink = anchors.some((a) => {
      const h = a.getAttribute("href") ?? "";
      return h && !h.startsWith("#") && !/^javascript:/i.test(h);
    });
    const opensByScript = row.hasAttribute("onclick") || anchors.some((a) => a.hasAttribute("onclick") || /^(#|javascript:)/i.test(a.getAttribute("href") ?? ""));
    if (!hasRealLink && opensByScript) scriptRows++;
    if (hasRealLink && row.tagName === "TR") linkRows++;
  }

  return { url: pageUrl, title, links: [...seen.values()].slice(0, 400), scriptRows, linkRows };
}

/** 기관 이름: og:site_name → application-name. 없으면 null (제목은 기관마다 순서가 달라 자르지 않는다) */
export function siteName(html: string): string | null {
  const { document } = parseHTML(html);
  for (const sel of ['meta[property="og:site_name"]', 'meta[name="og:site_name"]', 'meta[name="application-name"]']) {
    const v = cleanText(document.querySelector(sel)?.getAttribute("content") ?? "");
    if (v) return v.replace(/\s+/g, " ").slice(0, 80);
  }
  return null;
}

const LIST_TEXT = /^(목록|목록보기|목록으로|목록가기|리스트|list)$/i;
/** 글을 가리키는 쿼리 이름 (빠지면 목록) */
const POST_PARAM = /(seq|idx|id|no|sid|num)$/i;

const params = (u: URL) => [...u.searchParams.entries()];
/** a의 쿼리가 모두 b에 같은 값으로 있다 */
const paramsWithin = (a: URL, b: URL) => params(a).every(([k, v]) => b.searchParams.getAll(k).includes(v));
const trimSlash = (p: string) => p.replace(/\/+$/, "") || "/";

/**
 * 넣은 주소가 공고 한 건(글 보기)이면 그 게시판의 목록 주소. 목록처럼 보이거나 못 찾으면 null.
 * 규칙 (앞에서 맞는 것): ① 글자가 "목록"인 링크 ② 주소 끝 글 번호를 뗀 경로 (/announcements/72 → /announcements)
 * ③ 같은 경로에서 글 번호·mode=view 쿼리만 뺀 주소. 페이지에 실제로 있는 링크만 쓴다 (주소를 지어내지 않음)
 */
export function findListUrl(html: string, pageUrl: string): string | null {
  const page = readListPage(html, pageUrl);
  if (page.linkRows >= 3) return null; // 표에 글 링크가 여럿이면 이미 목록
  const self = new URL(canonicalLink(pageUrl));
  const { document } = parseHTML(html);
  const anchors: { url: URL; text: string; title: string }[] = [];
  for (const a of document.querySelectorAll("a[href]")) {
    const raw = a.getAttribute("href") ?? "";
    if (!raw || raw.startsWith("#") || /^(javascript|mailto|tel):/i.test(raw)) continue;
    let url: URL;
    try {
      url = new URL(canonicalLink(new URL(raw, pageUrl).toString()));
    } catch {
      continue;
    }
    if (url.host !== self.host || url.toString() === self.toString() || FILE.test(url.toString())) continue;
    anchors.push({ url, text: (a.textContent ?? "").replace(/\s+/g, ""), title: a.getAttribute("title") ?? "" });
  }

  const byText = anchors.find((a) => LIST_TEXT.test(a.text) || /목록으로/.test(a.title));
  if (byText) return byText.url.toString();

  const segs = trimSlash(self.pathname).split("/");
  if (segs.length > 2 && /^\d+$/.test(segs.at(-1)!)) {
    const parent = segs.slice(0, -1).join("/");
    const hit = anchors.find((a) => trimSlash(a.url.pathname) === parent && paramsWithin(a.url, self));
    if (hit) return hit.url.toString();
  }

  const viewish = params(self).some(([k, v]) => (k.toLowerCase() === "mode" && /view|read|detail/i.test(v)) || POST_PARAM.test(k));
  if (viewish) {
    const hit = anchors.find((a) => {
      if (a.url.pathname !== self.pathname || !paramsWithin(a.url, self) || params(a.url).length >= params(self).length) return false;
      const dropped = params(self).filter(([k]) => !a.url.searchParams.has(k));
      return dropped.every(([k, v]) => POST_PARAM.test(k) || /^(mode|page|pageIndex|pageNo|cpage)$/i.test(k) || /view|read|detail/i.test(v));
    });
    if (hit) return hit.url.toString();
  }
  return null;
}
