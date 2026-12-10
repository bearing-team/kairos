import { describe, expect, it } from "vitest";
import { readPage } from "./fetchPage";

describe("readPage", () => {
  it("<html>·<body>가 겹친 페이지에서도 본문을 읽는다", () => {
    // kdb-stage.cntt.co.kr/apply 구조를 줄인 것: 레이아웃 템플릿이 닫힌 뒤 페이지 템플릿이 html·head·body를 다시 연다
    const html = `<!DOCTYPE html>
<html lang="ko">
  <html lang="ko">
  <head><title>APPLY | KDB NextONE</title><script>var a = 1;</script></head>
</html>
  <head><link rel="stylesheet" href="/css/apply.css"></head>
  <body>
    <html lang="ko">
    <header><nav>ABOUT OFFICE APPLY</nav></header>
    <main>
      <h2>지원·신청</h2>
      <ul>
        <li>KDB NextONE 14기 <a href="/file/download/apply/s14/x_detail.pdf/(붙임2) KDB NextONE 14기 스타트업 모집공고문.pdf">공고문 다운로드</a></li>
      </ul>
    </main>
  </body>
</html>`;
    const page = readPage(html, "https://kdb-stage.cntt.co.kr/apply");
    expect(page.title).toBe("APPLY | KDB NextONE");
    expect(page.text).toContain("지원·신청");
    expect(page.text).toContain("KDB NextONE 14기");
    expect(page.text).not.toContain("ABOUT OFFICE APPLY");
    expect(page.links[0]?.href).toContain("/file/download/apply/s14/");
  });

  it("보통 페이지는 그대로", () => {
    const page = readPage("<html><head><title>t</title></head><body><p>접수 기간 2026.12.01 ~ 2026.12.31</p></body></html>", "https://example.com/");
    expect(page.text).toContain("접수 기간");
  });
});

describe("redirectedHome", () => {
  it("상세 주소가 첫 화면으로 넘어가면 true", async () => {
    const { redirectedHome } = await import("./manual");
    expect(redirectedHome("https://kdb-stage.cntt.co.kr/nextOne/apply2/22/2833", "https://kdb-stage.cntt.co.kr/")).toBe(true);
    expect(redirectedHome("https://a.kr/board/view?id=1", "https://a.kr/main.do")).toBe(true);
    expect(redirectedHome("https://a.kr/", "https://a.kr/")).toBe(false);
    expect(redirectedHome("https://a.kr/board/1", "https://a.kr/board/1")).toBe(false);
    expect(redirectedHome("https://a.kr/go/1", "https://b.kr/")).toBe(false);
  });
});
