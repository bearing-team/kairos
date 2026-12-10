import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canonicalLink, findListUrl, readListPage, siteName } from "./boardList";

const fx = (name: string) => readFileSync(`fixtures/boards/${name}`, "utf8");

describe("readListPage", () => {
  it("전북TP: 글 링크와 그 줄(마감일 포함)을 뽑는다", () => {
    const p = readListPage(fx("jbtp-list-20261125.html"), "https://www.jbtp.or.kr/board/list.jbtp?boardId=BBS_0000006&menuCd=DOM_000000102001000000&contentsSid=12");
    const post = p.links.find((l) => l.text.includes("전북형 스마트 제조AI 시범공장"));
    expect(post?.href).toBe("https://www.jbtp.or.kr/board/view.jbtp?menuCd=DOM_000000102001000000&boardId=BBS_0000006&dataSid=21231");
    expect(post?.context).toContain("2026-12-11");
    expect(p.linkRows).toBeGreaterThanOrEqual(3);
  });

  it("부산TP: 상대 주소(?mCode=…)를 목록 주소 기준으로 푼다", () => {
    const p = readListPage(fx("btp-list-20261125.html"), "https://www.btp.or.kr/kor/CMS/Board/Board.do?mCode=MN013");
    const post = p.links.find((l) => l.text.includes("스마트공장 구축지원사업"));
    expect(post?.href).toMatch(/^https:\/\/www\.btp\.or\.kr\/kor\/CMS\/Board\/Board\.do\?mCode=MN013&mode=view&/);
    expect(post?.context).toContain("접수기간");
  });

  it("중기부: 글을 스크립트로 여는 줄을 센다 (글 링크는 없다)", () => {
    const p = readListPage(fx("mss-list-20261125.html"), "https://www.mss.go.kr/site/smba/ex/bbs/List.do?cbIdx=310");
    expect(p.scriptRows).toBeGreaterThanOrEqual(3);
    expect(p.linkRows).toBeLessThan(3);
  });

  it("자기 자신·첨부·javascript 링크는 뺀다", () => {
    const html = `<a href="/list">목록 페이지</a><a href="javascript:go(1)">스크립트 글 제목</a><a href="/f/a.hwp">첨부 파일입니다</a><a href="/view?id=1">진짜 글 제목</a>`;
    const p = readListPage(html, "https://ex.kr/list");
    expect(p.links.map((l) => l.href)).toEqual(["https://ex.kr/view?id=1"]);
  });
});

describe("canonicalLink", () => {
  it("해시와 jsessionid를 지운다", () => {
    expect(canonicalLink("https://ex.kr/view.do;jsessionid=AB12?id=3#top")).toBe("https://ex.kr/view.do?id=3");
  });
});

describe("findListUrl · siteName", () => {
  const view = "https://www.bsia.or.kr/announcements/72?mcode=an011";

  it("부산기술창업투자원: 공고 한 건 주소 → 목록 주소, 기관 이름은 og:site_name", () => {
    const html = fx("bsia-view-20261210.html");
    expect(findListUrl(html, view)).toBe("https://www.bsia.or.kr/announcements?mcode=an011");
    expect(siteName(html)).toBe("부산기술창업투자원");
  });

  it("목록 주소를 넣으면 그대로 둔다 (null)", () => {
    expect(findListUrl(fx("bsia-list-20261210.html"), "https://www.bsia.or.kr/announcements?mcode=an011")).toBeNull();
    expect(findListUrl(fx("btp-list-20261125.html"), "https://www.btp.or.kr/kor/CMS/Board/Board.do?mCode=MN013")).toBeNull();
    expect(findListUrl(fx("jbtp-list-20261125.html"), "https://www.jbtp.or.kr/board/list.jbtp?boardId=BBS_0000006&menuCd=DOM_000000102001000000&contentsSid=12")).toBeNull();
  });

  it("글 번호를 뗀 경로가 페이지에 링크로 있으면 그게 목록 (\"목록\" 글자 없이)", () => {
    const html = `<a href="/notice?cat=2">사업공고 안내</a><a href="/notice?cat=3">다른 게시판</a>`;
    expect(findListUrl(html, "https://ex.kr/notice/15?cat=2")).toBe("https://ex.kr/notice?cat=2");
  });

  it("같은 경로에서 글 번호·mode=view만 뺀 링크", () => {
    const html = `<a href="Board.do?mCode=MN013">사업공고</a><a href="Board.do?mCode=MN014">입찰공고</a>`;
    expect(findListUrl(html, "https://ex.kr/Board.do?mCode=MN013&mode=view&mgr_seq=3&board_seq=99")).toBe("https://ex.kr/Board.do?mCode=MN013");
  });

  it("페이지에 없는 주소는 만들지 않는다", () => {
    expect(findListUrl(`<a href="/about">기관 소개 페이지</a>`, "https://ex.kr/notice/15")).toBeNull();
  });

  it("og:site_name이 없으면 null", () => {
    expect(siteName("<title>지원사업 > 사업공고</title>")).toBeNull();
    expect(siteName(fx("btp-list-20261125.html"))).toBe("부산테크노파크");
  });
});
