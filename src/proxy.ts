import { NextResponse, type NextRequest } from "next/server";
import { HOME_PATH } from "@/lib/routes";
import { findSessionUser, SESSION_COOKIE } from "@/server/auth/sessionLookup";

/**
 * "/"만 본다: 로그인했으면 홈으로, 아니면 소개 페이지.
 * 페이지 안에서 redirect()하면 정적 화면이 먼저 나가 로그인한 사용자에게도 소개 페이지가 잠깐 보인다.
 * 다른 화면의 로그인 확인은 그대로 requireUser()가 한다
 */
export async function proxy(request: NextRequest) {
  const response = (await isSignedIn(request)) ? NextResponse.redirect(homeUrl(request)) : NextResponse.next();
  // 같은 주소가 로그인 여부에 따라 달라지므로 CDN·브라우저가 저장하지 않게
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = { matcher: "/" };

async function isSignedIn(request: NextRequest): Promise<boolean> {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return false;
  try {
    return (await findSessionUser(token)) !== null;
  } catch (e) {
    // DB에 연결하지 못해도 소개 페이지는 보여준다
    console.error("[proxy] 세션을 확인하지 못했어요", e);
    return false;
  }
}

/** 예전 홈 주소(/?tab=…)로 들어와도 탭이 유지되게 쿼리는 그대로 넘긴다 */
function homeUrl(request: NextRequest): URL {
  const url = request.nextUrl.clone();
  url.pathname = HOME_PATH;
  return url;
}
