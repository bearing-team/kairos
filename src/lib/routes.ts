/** 로그인한 사용자의 홈. "/"는 소개 페이지라서 앱 안에서 홈으로 갈 때는 이 값만 쓴다 */
export const HOME_PATH = "/home";

/** 로그인 뒤 돌아갈 주소. 앱 안의 주소만 받고, 없거나 소개 페이지("/")면 홈으로 */
export function nextPath(v: unknown): string {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") && s !== "/" ? s : HOME_PATH;
}
