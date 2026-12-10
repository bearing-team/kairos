// 크롬 확장 공통 값 (화면·서버·확장 빌드가 같이 쓴다)

/**
 * 확장 ID. extension/manifest.json의 "key"(공개 키)로 고정된다 — 키를 바꾸면 이 값도 바꾼다.
 * 다른 빌드(웹스토어 등)를 쓰면 EXTENSION_ID 환경 변수(쉼표로 여러 개)로 덧붙인다
 */
export const DEFAULT_EXTENSION_ID = "npaphdldeolbkemopfjpjdnildgmekdf";

/** 확장 토큰 유효 기간 */
export const EXTENSION_TOKEN_DAYS = 90;

/** 확장에 넘기는 메시지 (externally_connectable) */
export type ConnectMessage = { type: "kairos-connect"; token: string; baseUrl: string; user: { name: string | null; companyName: string } };

/** "Chrome · macOS" 같은 이름 (navigator.userAgent에서) */
export function browserLabel(ua: string): string {
  const browser = /Edg\//.test(ua) ? "Edge" : /Whale\//.test(ua) ? "Whale" : /Chrome\//.test(ua) ? "Chrome" : "브라우저";
  const os = /Mac OS X|Macintosh/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : /CrOS/.test(ua) ? "ChromeOS" : "기타";
  return `${browser} · ${os}`;
}
