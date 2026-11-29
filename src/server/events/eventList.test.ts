import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { robotsAllows } from "@/server/sources/robots";
import { EVENT_LIST_MAX } from "@/server/prompts/event-list.v1";
import { dateInLine, itemKeys, planCheck, readEventList, toCandidates, type ListItem } from "./eventList";
import { nextFailures } from "./sources";

const fx = (name: string) => readFileSync(join(process.cwd(), "fixtures/events", name), "utf8");
const TODAY = "2026-11-29";

describe("readEventList", () => {
  it("루마: 링크가 없어도 JSON-LD 목록에서 행사 주소와 날짜를 읽는다", () => {
    const { items } = readEventList(fx("luma-list-20261129.html"), "https://luma.com/seoul");
    expect(items[0]).toMatchObject({ url: "https://luma.com/em80y90g", known: { title: "KSGC Official Kickoff", startDate: "2026-12-01", endDate: null } });
    expect(items.filter((i) => i.known)).toHaveLength(3);
    // LLM 없이는 구조화 데이터로 읽은 행사만
    expect(toCandidates(items, null, TODAY).candidates).toHaveLength(3);
  });

  it("코엑스: 카드 링크와 날짜", () => {
    const { items } = readEventList(fx("coex-list-20261129.html"), "https://www.coex.co.kr/event/full-schedules/");
    const n = items.findIndex((i) => i.line.includes("소프트웨이브 2026")) + 1;
    expect(n).toBeGreaterThan(0);
    const { candidates } = toCandidates(items, [{ n, title: "소프트웨이브 2026", startDate: "2026-12-02", endDate: "2026-12-04" }], TODAY);
    expect(candidates[0]).toMatchObject({ title: "소프트웨이브 2026", startDate: "2026-12-02", endDate: "2026-12-04" });
    expect(candidates[0].url).toContain("https://www.coex.co.kr/exhibitions/");
  });

  it("스타트업얼라이언스: 카드 글자가 붙지 않는다", () => {
    const { items } = readEventList(fx("startupall-list-20261129.html"), "https://www.startupall.kr/programs/info");
    const e = items.find((i) => i.url.endsWith("/programs/info/573"))!;
    expect(e.line).toContain("모집중 [프레스데이] 디지털·헬스케어 스타트업 2026년 11월 19일");
  });

  it("글자가 없는 이미지 링크는 alt를 쓰고, 추적 값·파일·구글폼·자기 주소를 뺀다", () => {
    const html = `<body><a href="/e/1?utm_source=x"><img alt="창업 데모데이"></a><a href="/e/1">더보기 버튼</a><a href="/list#top">목록 처음으로</a>
      <a href="/a.pdf">안내문 내려받기</a><a href="https://forms.gle/abc">행사 신청하기</a><a href="javascript:go(1)">스크립트 행사</a></body>`;
    expect(readEventList(html, "https://example.com/list").items.map((i) => [i.url, i.text])).toEqual([["https://example.com/e/1", "창업 데모데이"]]);
  });

  it("바로 옆 카드의 날짜가 섞이지 않는다", () => {
    const html = `<div><div><a href="/e/1">첫째 행사</a><p>2026.12.01</p></div><div><a href="/e/2">둘째 행사</a><p>2026.12.02</p></div></div>`;
    expect(readEventList(`<body>${html}</body>`, "https://example.com/").items.map((i) => i.line)).toEqual(["첫째 행사 || 첫째 행사 2026.12.01", "둘째 행사 || 둘째 행사 2026.12.02"]);
  });
});

describe("toCandidates", () => {
  const item = (line: string, i = 1) => ({ key: `https://example.com/e/${i}`, url: `https://example.com/e/${i}`, line, text: line, known: null });

  it("번호 밖·겹친 번호를 버리고, 줄에 없는 제목과 날짜는 쓰지 않는다", () => {
    const r = toCandidates(
      [item("창업 포럼 12.05 개최")],
      [
        { n: 1, title: "지어낸 행사", startDate: "2026-12-05", endDate: null },
        { n: 1, title: "창업 포럼", startDate: null, endDate: null },
        { n: 2, title: "없는 줄", startDate: null, endDate: null },
        { n: 0, title: "없는 줄", startDate: null, endDate: null },
      ],
      TODAY,
    );
    expect(r.candidates).toEqual([{ url: "https://example.com/e/1", title: "창업 포럼 12.05 개최", startDate: null, endDate: null }]);
  });

  it("끝난 행사는 빼고, 마지막 날을 확인하지 못한 행사는 남긴다", () => {
    const items = [item("지난 포럼 2026.11.20", 1), item("여러 날 전시 2026.11.25 - 30", 2), item("오늘 포럼 2026.11.29", 3)];
    const r = toCandidates(
      items,
      [
        { n: 1, title: "지난 포럼", startDate: "2026-11-20", endDate: null },
        { n: 2, title: "여러 날 전시", startDate: "2026-11-25", endDate: "2026-11-30" },
        { n: 3, title: "오늘 포럼", startDate: "2026-11-29", endDate: null },
      ],
      TODAY,
    );
    expect(r.ended).toBe(1);
    expect(r.candidates.map((c) => c.title)).toEqual(["여러 날 전시", "오늘 포럼"]);
  });

  it("dateInLine은 연도와 월·일이 모두 있어야 한다", () => {
    expect(dateInLine("2026-12-05", "2026년 12월 5일")).toBe("2026-12-05");
    expect(dateInLine("2026-12-05", "2026.12.05 - 12.06")).toBe("2026-12-05");
    expect(dateInLine("2026-12-06", "2026.12.05 - 12.06")).toBe("2026-12-06");
    expect(dateInLine("2026-12-05", "12.05")).toBeNull();
    expect(dateInLine("2026-02-05", "2026.12.05")).toBeNull();
  });
});

describe("매일 확인", () => {
  const at = (url: string, line = "행사"): ListItem => ({ key: url, url, line, text: line, known: null });

  it("코엑스: 주소에 붙은 검색 날짜가 바뀌어도 key가 같다", () => {
    const html = fx("coex-list-20261129.html");
    const url = "https://www.coex.co.kr/event/full-schedules/";
    const keys = (h: string) => readEventList(h, url).items.filter((i) => i.url.includes("/exhibitions/")).map((i) => i.key);
    const next = html.replaceAll("search_start_date=2026.11.29", "search_start_date=2026.11.30").replaceAll("search_end_date=2026.12.29", "search_end_date=2026.12.30");
    expect(next).not.toBe(html);
    expect(keys(html).length).toBeGreaterThan(5);
    expect(keys(next)).toEqual(keys(html));
    expect(new Set(keys(html)).size).toBe(keys(html).length);
  });

  it("쿼리로 행사를 구분하거나 행사가 적으면 주소 그대로", () => {
    const byQuery = [1, 2, 3, 4, 5, 6].map((n) => at(`https://a.kr/ex/detail.php?idx=${n}&tab=1`));
    expect(itemKeys(byQuery).map((i) => i.key)).toEqual(byQuery.map((i) => i.url));
    const few = [1, 2].map((n) => at(`https://a.kr/e/${n}?d=2026.11.29`));
    expect(itemKeys(few).map((i) => i.key)).toEqual(few.map((i) => i.url));
  });

  it("고르지 않은 줄과 끝난 행사는 판단이 끝난 것으로, 후보는 저장한 뒤에", () => {
    const items = [at("https://a.kr/1", "포럼 2026.12.05"), at("https://a.kr/2", "메뉴"), at("https://a.kr/3", "지난 포럼 2026.11.01")];
    const r = planCheck(items, [{ n: 1, title: "포럼", startDate: "2026-12-05", endDate: null }, { n: 3, title: "지난 포럼", startDate: "2026-11-01", endDate: null }], TODAY);
    expect(r.todo.map((c) => c.url)).toEqual(["https://a.kr/1"]);
    expect(r.settled).toEqual(["https://a.kr/2", "https://a.kr/3"]);
  });

  it("개수 한도까지 골랐으면 마지막으로 고른 줄 뒤는 다음에 다시 본다", () => {
    const items = Array.from({ length: EVENT_LIST_MAX + 10 }, (_, i) => at(`https://a.kr/${i + 1}`, `포럼 ${i + 1}`));
    const picks = Array.from({ length: EVENT_LIST_MAX }, (_, i) => ({ n: i + 2, title: `포럼 ${i + 2}`, startDate: null, endDate: null }));
    const r = planCheck(items, picks, TODAY);
    expect(r.todo).toHaveLength(EVENT_LIST_MAX);
    expect(r.settled).toEqual(["https://a.kr/1"]);
  });

  it("세 번 열지 못하면 그만 열고, 성공하면 실패 기록을 지운다", () => {
    expect(nextFailures(["a"], ["a"], [])).toEqual({ failed: ["a", "a"], dropped: [] });
    expect(nextFailures(["a", "b", "a"], ["a"], ["b"])).toEqual({ failed: [], dropped: ["a"] });
  });
});

describe("robotsAllows", () => {
  const url = (path: string) => `https://example.com${path}`;

  it("막힌 사이트와 허용한 한 페이지", () => {
    expect(robotsAllows("User-agent: *\nAllow: /ads.txt\nDisallow: /", url("/event"))).toBe(false); // 온오프믹스
    expect(robotsAllows("User-agent: *\nDisallow: /\nAllow: /$", url("/"))).toBe(true); // 창조경제혁신센터
    expect(robotsAllows("User-agent: *\nDisallow: /\nAllow: /$", url("/busan/"))).toBe(false);
  });

  it("와일드카드, 가장 긴 규칙, 이름이 같은 묶음 우선", () => {
    const eventus = "User-agent:*\nAllow:/\nDisallow:/rss/event\nDisallow:/*/user/applicant/*";
    expect(robotsAllows(eventus, url("/search?page=1"))).toBe(true);
    expect(robotsAllows(eventus, url("/rss/event"))).toBe(false);
    expect(robotsAllows(eventus, url("/a/user/applicant/1"))).toBe(false);
    expect(robotsAllows("User-agent: *\nDisallow:\n\nUser-agent: Kairos\nDisallow: /", url("/"))).toBe(false);
    expect(robotsAllows("User-agent: Googlebot\nDisallow: /", url("/"))).toBe(true);
    expect(robotsAllows("User-agent: a\nUser-agent: *\nDisallow: /x", url("/x/1"))).toBe(false);
  });

  it("robots.txt가 없거나 HTML이 오면 허용", () => {
    expect(robotsAllows("", url("/"))).toBe(true);
    expect(robotsAllows("<html><body>없는 페이지</body></html>", url("/"))).toBe(true);
  });
});
