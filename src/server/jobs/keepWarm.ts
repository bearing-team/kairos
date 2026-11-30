// 배포된 웹(Amplify)은 한동안 요청이 없으면 꺼져서 다음 첫 접속이 약 4초 걸린다 (2026-11-30 측정: 2분 30초 쉬면 켜져 있고 5분 30초엔 꺼짐).
// 워커가 그보다 자주 /api/health를 불러 켜 둔다. 서버 하나만 켜 두므로 동시 접속·새 배포 직후에는 여전히 느릴 수 있다

export const KEEP_WARM_MS = 2 * 60_000;
const TIMEOUT_MS = 15_000;

/** 부를 주소. 배포된 주소(https)가 아니면 null — 로컬에서는 부르지 않는다 */
export function healthUrl(base = process.env.APP_BASE_URL): string | null {
  try {
    const url = new URL("/api/health", base?.trim());
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

/** 한 번 부른다. 성공하면 null, 아니면 이유 (실패해도 던지지 않는다) */
export async function pingWeb(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    await res.arrayBuffer(); // 본문을 다 읽어야 연결이 정리된다
    return res.ok ? null : `응답 ${res.status}`;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** 바로 한 번, 그 뒤로 2분마다 부른다. 로그는 실패가 시작될 때와 다시 될 때만 남긴다. 돌려주는 함수를 부르면 멈춘다 */
export function startKeepWarm(url: string): () => void {
  let failing = false;
  const tick = async () => {
    const error = await pingWeb(url);
    if (error && !failing) console.warn(`[keep-warm] 웹 호출 실패 — ${error}`);
    if (!error && failing) console.log("[keep-warm] 웹 호출이 다시 돼요");
    failing = error !== null;
  };
  void tick();
  const timer = setInterval(tick, KEEP_WARM_MS);
  return () => clearInterval(timer);
}
