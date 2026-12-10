// 게시판 연결 전에 주소 읽기: 공고 한 건 주소면 목록 주소로 바꾸고, 기관 이름을 찾는다
import { canonicalLink, findListUrl, readListPage, siteName } from "./boardList";
import { fetchHtml, normalizeUrl } from "./fetchPage";

export type BoardPage = {
  /** 연결할 목록 주소 (canonicalLink) */
  url: string;
  /** 넣은 주소가 공고 한 건이었으면 그 주소 */
  fromPost: string | null;
  /** 기관 이름 (og:site_name), 없으면 페이지 제목 */
  name: string | null;
  scriptRows: number;
  linkRows: number;
};

/** 주소를 열어 목록 주소·이름을 정한다. 목록 주소를 다시 못 열면 넣은 주소를 그대로 쓴다 */
export async function openBoardPage(rawUrl: string): Promise<BoardPage> {
  const first = await fetchHtml(canonicalLink(normalizeUrl(rawUrl)));
  let page = first;
  let fromPost: string | null = null;
  const listUrl = findListUrl(first.html, first.url);
  if (listUrl) {
    try {
      page = await fetchHtml(listUrl);
      fromPost = canonicalLink(first.url);
    } catch {
      page = first;
    }
  }
  const list = readListPage(page.html, page.url);
  return {
    url: canonicalLink(page.url),
    fromPost,
    name: siteName(page.html) ?? siteName(first.html) ?? list.title,
    scriptRows: list.scriptRows,
    linkRows: list.linkRows,
  };
}
