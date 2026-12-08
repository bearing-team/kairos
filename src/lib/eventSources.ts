// 행사 소스 화면의 "추천 소스" (M6 3단계). 화면·서버 공통, 순수
// 부산창업포털: 행사 목록(/biz_sup)은 스크립트로 불러와 링크가 없다. 첫 화면에는 "행사·네트워크" 글이 링크로 보여서
// 첫 화면을 소스로 쓴다 (2026-11-29 행사 모음 확인, 2026-12-08 다시 확인)

export type SuggestedEventSource = {
  key: "bizinfo" | "busan";
  kind: "bizinfo_api" | "page";
  name: string;
  /** 페이지 소스의 목록 주소. API는 빈 값 (서버가 요청 주소를 넣는다) */
  url: string;
  description: string;
};

export const SUGGESTED_EVENT_SOURCES: SuggestedEventSource[] = [
  {
    key: "bizinfo",
    kind: "bizinfo_api",
    name: "기업마당 행사정보",
    url: "",
    description: "전국의 교육·세미나·설명회. 우리 지역과 가까운 곳·전국·온라인 행사만 하루 20개까지 가져와요 (기업마당 키 필요)",
  },
  {
    key: "busan",
    kind: "page",
    name: "부산창업포털",
    url: "https://www.busanstartup.kr/",
    description: "부산창업포털 첫 화면에 올라온 행사·네트워크 글을 골라 가져와요",
  },
];

/** 이미 연결한 추천 소스인지. API는 종류로, 페이지는 주소로 본다 */
export function isSuggestedConnected(s: SuggestedEventSource, rows: { kind: string; url: string }[]): boolean {
  return s.kind === "bizinfo_api" ? rows.some((r) => r.kind === "bizinfo_api") : rows.some((r) => r.kind === "page" && r.url === s.url);
}
