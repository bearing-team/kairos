// Kairos 자동 채우기 — 백그라운드 (서비스 워커)
// - 아이콘을 누른 탭에만 콘텐츠 스크립트를 넣는다 (activeTab: 모든 사이트 권한을 받지 않음)
// - Kairos 토큰은 여기서만 쓴다. 콘텐츠 스크립트는 {path, body}만 넘기고 결과를 받는다
// - 토큰은 Kairos 연결 화면이 externally_connectable로 넘겨 준다 (Kairos 주소에서 온 메시지만)
import { BASES, type BgRequest, type BgResponse, type Conn } from "./shared";

const CONN_KEY = "kairos:conn";
const BASE_KEY = "kairos:base";

async function getConn(): Promise<Conn | null> {
  const r = await chrome.storage.local.get(CONN_KEY);
  return (r[CONN_KEY] as Conn | undefined) ?? null;
}

async function getBase(): Promise<string> {
  const r = await chrome.storage.local.get(BASE_KEY);
  const b = r[BASE_KEY] as string | undefined;
  return b && BASES.includes(b) ? b : BASES[0];
}

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
  } catch (e) {
    // chrome:// 페이지·웹스토어 등은 넣을 수 없다
    console.warn("[kairos] 이 탭에는 넣을 수 없어요", e);
  }
});

chrome.runtime.onMessageExternal.addListener((msg, sender, sendResponse) => {
  const origin = sender.origin ?? (sender.url ? new URL(sender.url).origin : "");
  if (!BASES.includes(origin) || !msg || msg.type !== "kairos-connect" || msg.baseUrl !== origin || typeof msg.token !== "string" || !/^kx_[A-Za-z0-9_-]{20,}$/.test(msg.token)) {
    sendResponse({ ok: false });
    return;
  }
  const conn: Conn = { token: msg.token, baseUrl: origin, user: { name: msg.user?.name ?? null, companyName: String(msg.user?.companyName ?? "") } };
  chrome.storage.local.set({ [CONN_KEY]: conn, [BASE_KEY]: origin }).then(() => sendResponse({ ok: true }));
  return true;
});

async function api(req: Extract<BgRequest, { type: "api" }>): Promise<BgResponse> {
  const conn = await getConn();
  if (!conn) return { ok: false, status: 401, error: "Kairos에 연결해 주세요" };
  try {
    const res = await fetch(`${conn.baseUrl}${req.path}`, {
      method: req.method,
      headers: { authorization: `Bearer ${conn.token}`, ...(req.body ? { "content-type": "application/json" } : {}) },
      body: req.body ? JSON.stringify(req.body) : undefined,
    });
    const data = await res.json().catch(() => null);
    if (res.status === 401) await chrome.storage.local.remove(CONN_KEY);
    if (!res.ok) return { ok: false, status: res.status, error: (data as { error?: string } | null)?.error ?? `Kairos가 응답하지 않아요 (${res.status})` };
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0, error: "Kairos에 닿지 않아요. 인터넷 연결이나 연결 주소를 확인해 주세요" };
  }
}

chrome.runtime.onMessage.addListener((req: BgRequest, sender, sendResponse) => {
  // 이 확장의 콘텐츠 스크립트에서 온 것만
  if (sender.id !== chrome.runtime.id) return;
  (async (): Promise<BgResponse> => {
    switch (req.type) {
      case "state": {
        const [conn, base] = await Promise.all([getConn(), getBase()]);
        return { ok: true, status: 200, data: { connected: !!conn, user: conn?.user ?? null, baseUrl: conn?.baseUrl ?? base } };
      }
      case "api":
        return api(req);
      case "connect": {
        const base = await getBase();
        await chrome.tabs.create({ url: `${base}/login?next=${encodeURIComponent("/extension/connect")}`, index: sender.tab ? sender.tab.index + 1 : undefined });
        return { ok: true, status: 200 };
      }
      case "open": {
        const conn = await getConn();
        const base = conn?.baseUrl ?? (await getBase());
        if (!req.path.startsWith("/")) return { ok: false, status: 400, error: "주소가 이상해요" };
        await chrome.tabs.create({ url: `${base}${req.path}`, index: sender.tab ? sender.tab.index + 1 : undefined });
        return { ok: true, status: 200 };
      }
      case "set-base": {
        if (!BASES.includes(req.baseUrl)) return { ok: false, status: 400, error: "허용하지 않은 주소예요" };
        const conn = await getConn();
        await chrome.storage.local.set({ [BASE_KEY]: req.baseUrl });
        if (conn && conn.baseUrl !== req.baseUrl) await chrome.storage.local.remove(CONN_KEY);
        return { ok: true, status: 200 };
      }
      case "disconnect":
        await chrome.storage.local.remove(CONN_KEY);
        return { ok: true, status: 200 };
    }
  })().then(sendResponse);
  return true;
});
