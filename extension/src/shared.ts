// 백그라운드 ↔ 콘텐츠 스크립트 메시지 모양

declare const __KAIROS_BASES__: string[];

/** 연결할 수 있는 Kairos 주소 (manifest host_permissions에서 빌드 때 넣는다). 첫 번째가 기본 */
export const BASES: string[] = __KAIROS_BASES__;

export type Conn = { token: string; baseUrl: string; user: { name: string | null; companyName: string } };

export type BgRequest =
  | { type: "state" }
  | { type: "api"; method: "GET" | "POST"; path: string; body?: unknown }
  | { type: "connect" }
  | { type: "open"; path: string }
  | { type: "set-base"; baseUrl: string }
  | { type: "disconnect" };

export type BgResponse = { ok: boolean; status: number; data?: unknown; error?: string };

export function send<T = unknown>(req: BgRequest): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(req, (res: BgResponse | undefined) => {
        if (chrome.runtime.lastError || !res) return resolve({ ok: false, status: 0, error: "확장을 다시 불러와 주세요 (chrome://extensions에서 새로고침)" });
        resolve(res.ok ? { ok: true, data: res.data as T } : { ok: false, status: res.status, error: res.error ?? "알 수 없는 오류" });
      });
    } catch {
      resolve({ ok: false, status: 0, error: "확장을 다시 불러와 주세요 (chrome://extensions에서 새로고침)" });
    }
  });
}
