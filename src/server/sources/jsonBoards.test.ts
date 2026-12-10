import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findJsonBoard, formValues } from "./jsonBoards";

const fx = (name: string) => readFileSync(`fixtures/boards/${name}`, "utf8");
const LIST = "https://www.bsia.or.kr/announcements?mcode=an011";

describe("JSON 목록 게시판: 부산기술창업투자원", () => {
  const board = findJsonBoard(LIST)!;

  it("목록 주소만 대상으로 잡는다 (글 보기·다른 사이트는 아님)", () => {
    expect(board).not.toBeNull();
    expect(findJsonBoard("https://bsia.or.kr/announcements/?mcode=an011")).toBe(board);
    expect(findJsonBoard("https://www.bsia.or.kr/announcements/72?mcode=an011")).toBeNull();
    expect(findJsonBoard("https://www.btp.or.kr/announcements")).toBeNull();
  });

  it("목록 HTML의 검색 폼 값으로 API 주소를 만든다 (진행 중 state=ipg)", () => {
    const api = new URL(board.apiUrl(new URL(LIST), fx("bsia-list-20261210.html"))!);
    expect(api.origin + api.pathname).toBe("https://www.bsia.or.kr/api/announcements");
    expect(Object.fromEntries(api.searchParams)).toMatchObject({ pno: "1", use_yn: "Y", mcode: "an011", userYn: "Y", state: "ipg", knd: "title", order: "indt", sort: "" });
  });

  it("실제 응답에서 글 주소·제목·신청 기간 줄을 뽑는다", () => {
    const links = board.read(JSON.parse(fx("bsia-api-20261210.json")), new URL(LIST));
    expect(links).toHaveLength(5);
    expect(links[0]).toEqual({
      href: "https://www.bsia.or.kr/announcements/72?mcode=an011",
      text: "2026년 창업공간100 입주기업 모집공고(4차)",
      context: expect.stringContaining("신청기간 2026-12-04 14:00 ~ 2026-12-11 18:00"),
    });
    expect(links[0].context).toContain("주관기관 부산기술창업투자원");
    // 기간이 없는 공고는 상시 (사이트 화면과 같음)
    expect(links.find((l) => l.href.endsWith("/announcements/44?mcode=an011"))?.context).toContain("신청기간 상시");
  });

  it("모양이 다른 응답은 거절한다", () => {
    expect(() => board.read({ resultCode: 500, list: [] }, new URL(LIST))).toThrow();
    expect(() => board.read({ resultCode: 200, list: [{ seq: 1 }] }, new URL(LIST))).toThrow();
  });
});

describe("formValues", () => {
  it("serialize()처럼: 선택 상자는 고른 값, 꺼진·안 고른 체크는 뺀다", () => {
    const html = `<form id="f"><input type="hidden" name="a" value="1"><select name="s"><option value="x">X</option><option value="y" selected>Y</option></select>
      <input type="checkbox" name="c" value="on1"><input type="text" name="d" disabled value="z"><input name="e"><button name="b">검색</button></form>`;
    expect(formValues(html, "#f")).toEqual([["a", "1"], ["s", "y"], ["e", ""]]);
    expect(formValues(html, "#none")).toBeNull();
  });
});
