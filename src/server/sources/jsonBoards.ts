// 목록 HTML에 글 링크가 없고, 페이지 스크립트가 같은 출처의 JSON 목록 API로 글을 그리는 게시판.
// 범용 감지(스크립트에서 API 주소·링크 틀 추측)는 깨지기 쉬워 사이트별로 한 줄씩 둔다.
// 필드명은 실제 응답(fixtures/boards/*-api-*.json)으로 확인한 것만 쓴다.
// server-only를 붙이지 않는다: 워커·pnpm sync(tsx)에서도 쓴다
import { parseHTML } from "linkedom";
import { z } from "zod";
import { canonicalLink, type ListLink } from "./boardList";
import { fetchJson } from "./fetchPage";
import { assertRobotsAllowed } from "./robots";

export type JsonBoard = {
  name: string;
  /** 연결한 목록 주소가 이 어댑터 대상인지 */
  matches: (listUrl: URL) => boolean;
  /** 목록 HTML(검색 폼 값)로 API 주소를 만든다. 못 만들면 null */
  apiUrl: (listUrl: URL, html: string) => string | null;
  /** API 응답 → 글 후보. 모양이 다르면 Error */
  read: (json: unknown, listUrl: URL) => ListLink[];
};

/** jQuery serialize()처럼 폼의 이름 있는 입력 값을 모은다 (선택 상자는 고른 것, 없으면 첫 보기) */
export function formValues(html: string, selector: string): [string, string][] | null {
  const { document } = parseHTML(html);
  const form = document.querySelector(selector);
  if (!form) return null;
  const out: [string, string][] = [];
  for (const el of form.querySelectorAll("input[name], select[name], textarea[name]")) {
    const name = el.getAttribute("name")!;
    if (el.hasAttribute("disabled")) continue;
    if (el.tagName === "SELECT") {
      const opt = el.querySelector("option[selected]") ?? el.querySelector("option");
      out.push([name, opt?.getAttribute("value") ?? opt?.textContent?.trim() ?? ""]);
    } else if (el.tagName === "TEXTAREA") {
      out.push([name, el.textContent ?? ""]);
    } else {
      const type = (el.getAttribute("type") ?? "text").toLowerCase();
      if (["submit", "button", "reset", "file", "image"].includes(type)) continue;
      if ((type === "checkbox" || type === "radio") && !el.hasAttribute("checked")) continue;
      out.push([name, el.getAttribute("value") ?? (type === "checkbox" || type === "radio" ? "on" : "")]);
    }
  }
  return out;
}

const idValue = (html: string, id: string) => parseHTML(html).document.querySelector(`#${id}`)?.getAttribute("value") ?? "";
const day = (s: string | null | undefined) => (s ? s.slice(0, 16) : null);

// 부산기술창업투자원 사업공고. /assets/user/script/contents/announcements.js의 getList()·makeUserList()를 따른다:
// GET /api/announcements?<#searchForm 값>&order=<#order>&sort=<#sort> → list[].bsa_seq로 /announcements/{bsa_seq}?mcode=…
// 폼의 state=ipg가 진행 중인 공고만 돌려준다 (2026-12-10 응답 5건, 페이지 1개)
const BsiaItem = z.object({
  bsa_seq: z.number().int().positive(),
  bsa_title: z.string().min(1),
  bs_title: z.string().nullish(),
  bs_type_str: z.string().nullish(),
  bsa_agency: z.string().nullish(),
  bsa_sdt: z.string().nullish(),
  bsa_edt: z.string().nullish(),
  bsa_apl_sdt: z.string().nullish(),
  bsa_apl_edt: z.string().nullish(),
});
const BsiaResponse = z.object({ resultCode: z.literal(200), list: z.array(BsiaItem) });

const bsia: JsonBoard = {
  name: "부산기술창업투자원",
  matches: (u) => /^(www\.)?bsia\.or\.kr$/i.test(u.hostname) && u.pathname.replace(/\/+$/, "") === "/announcements",
  apiUrl(listUrl, html) {
    const fields = formValues(html, "#searchForm");
    if (!fields) return null;
    const q = new URLSearchParams(fields);
    q.set("pno", "1");
    q.set("order", idValue(html, "order"));
    q.set("sort", idValue(html, "sort"));
    return new URL(`/api/announcements?${q}`, listUrl).toString();
  },
  read(json, listUrl) {
    const data = BsiaResponse.parse(json);
    const mcode = listUrl.searchParams.get("mcode");
    return data.list.map((it) => {
      const href = canonicalLink(new URL(`/announcements/${it.bsa_seq}${mcode ? `?mcode=${encodeURIComponent(mcode)}` : ""}`, listUrl).toString());
      const apply = it.bsa_apl_sdt || it.bsa_apl_edt ? `신청기간 ${day(it.bsa_apl_sdt) ?? ""} ~ ${day(it.bsa_apl_edt) ?? ""}` : "신청기간 상시";
      const context = [it.bs_type_str && `[${it.bs_type_str}]`, it.bs_title, it.bsa_title, it.bsa_agency && `주관기관 ${it.bsa_agency}`, apply]
        .filter(Boolean)
        .join(" · ");
      return { href, text: it.bsa_title.slice(0, 200), context: context.slice(0, 240) };
    });
  },
};

export const JSON_BOARDS: JsonBoard[] = [bsia];

export const findJsonBoard = (listUrl: string): JsonBoard | null => {
  const u = new URL(listUrl);
  return JSON_BOARDS.find((b) => b.matches(u)) ?? null;
};

/**
 * 목록 HTML에 글 링크가 없을 때, 어댑터가 있으면 JSON 목록 API로 글 후보를 읽는다. 어댑터가 없으면 null.
 * 목록 페이지를 넘어 자동으로 여는 주소라 robots.txt를 따른다
 */
export async function readJsonBoard(listUrl: string, html: string): Promise<ListLink[] | null> {
  const board = findJsonBoard(listUrl);
  if (!board) return null;
  const api = board.apiUrl(new URL(listUrl), html);
  if (!api) throw new Error("게시판 목록 모양이 바뀌어 글을 찾지 못했어요");
  await assertRobotsAllowed(api);
  const json = await fetchJson(api, listUrl);
  try {
    return board.read(json, new URL(listUrl));
  } catch {
    throw new Error("게시판 목록 응답 모양이 바뀌어 글을 찾지 못했어요");
  }
}
