import "server-only";
import { randomBytes } from "node:crypto";
import { prisma } from "@/server/db";
import { ensureSecrets } from "@/server/secrets";
import { tokenId, type CurrentUser } from "@/server/auth/sessionLookup";
import { DEFAULT_EXTENSION_ID, EXTENSION_TOKEN_DAYS } from "@/lib/extension";

// 크롬 확장 인증: 쿠키가 아니라 Authorization: Bearer <토큰>만 받는다 (docs/briefs/autofill-extension.md A절)
// 토큰은 세션처럼 sha256만 DB에. 화면에는 끝 4자리만

/** 연결: 토큰을 새로 만들어 한 번만 돌려준다 */
export async function issueExtensionToken(userId: string, label: string): Promise<string> {
  const token = `kx_${randomBytes(32).toString("base64url")}`;
  await prisma.extensionToken.create({
    data: { id: tokenId(token), userId, last4: token.slice(-4), label: label.slice(0, 60), expiresAt: new Date(Date.now() + EXTENSION_TOKEN_DAYS * 86_400_000) },
  });
  return token;
}

export function listExtensionTokens(userId: string) {
  return prisma.extensionToken.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
    select: { id: true, label: true, last4: true, createdAt: true, lastUsedAt: true, expiresAt: true },
  });
}

/** 연결 끊기: 내 토큰만 */
export async function revokeExtensionToken(userId: string, id: string): Promise<boolean> {
  const r = await prisma.extensionToken.updateMany({ where: { id, userId, revokedAt: null }, data: { revokedAt: new Date() } });
  return r.count > 0;
}

const USE_TOUCH_MS = 5 * 60_000;

/** 요청의 Bearer 토큰 → 사용자. 끊었거나 끝난 토큰, 회사 없는 계정이면 null */
export async function extensionUser(req: Request): Promise<CurrentUser | null> {
  const m = req.headers.get("authorization")?.match(/^Bearer\s+(kx_[A-Za-z0-9_-]{20,})$/);
  if (!m) return null;
  const [t] = await Promise.all([
    prisma.extensionToken.findUnique({
      where: { id: tokenId(m[1]) },
      select: { id: true, revokedAt: true, expiresAt: true, lastUsedAt: true, user: { select: { id: true, name: true, email: true, companyId: true, passwordHash: true } } },
    }),
    ensureSecrets(),
  ]);
  if (!t || t.revokedAt || t.expiresAt < new Date() || !t.user.companyId || !t.user.passwordHash) return null;
  if (!t.lastUsedAt || Date.now() - t.lastUsedAt.getTime() > USE_TOUCH_MS) {
    prisma.extensionToken.update({ where: { id: t.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  }
  return { id: t.user.id, name: t.user.name, email: t.user.email, companyId: t.user.companyId };
}

/** 허용하는 확장 출처 (chrome-extension://<ID>) */
export function allowedExtensionOrigins(): string[] {
  const ids = [DEFAULT_EXTENSION_ID, ...(process.env.EXTENSION_ID ?? "").split(",")].map((s) => s.trim()).filter((s) => /^[a-p]{32}$/.test(s));
  return [...new Set(ids)].map((id) => `chrome-extension://${id}`);
}

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin");
  const h: Record<string, string> = { vary: "Origin", "cache-control": "no-store" };
  if (origin && allowedExtensionOrigins().includes(origin)) {
    h["access-control-allow-origin"] = origin;
    h["access-control-allow-headers"] = "authorization, content-type";
    h["access-control-allow-methods"] = "GET, POST, OPTIONS";
    h["access-control-max-age"] = "600";
  }
  return h;
}

/** 프리플라이트 */
export function extOptions(req: Request): Response {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

export function extJson(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(req), "content-type": "application/json; charset=utf-8" } });
}

/** 확장 API 공통: 출처·토큰 확인 → 처리. 실패는 { error } JSON */
export async function withExtension(req: Request, handler: (me: CurrentUser) => Promise<unknown>): Promise<Response> {
  const origin = req.headers.get("origin");
  // 브라우저 확장이 아닌 다른 웹페이지에서 부르는 것은 막는다 (출처가 없으면 도구·테스트 호출로 보고 토큰만 본다)
  if (origin && !allowedExtensionOrigins().includes(origin)) return extJson(req, { error: "허용하지 않은 출처예요" }, 403);
  const me = await extensionUser(req);
  if (!me) return extJson(req, { error: "다시 연결해 주세요", code: "unauthorized" }, 401);
  try {
    return extJson(req, await handler(me));
  } catch (e) {
    if (e instanceof ExtError) return extJson(req, { error: e.message }, e.status);
    console.error("[ext]", e);
    return extJson(req, { error: "Kairos에서 처리하지 못했어요. 잠시 뒤 다시 해 주세요" }, 500);
  }
}

export class ExtError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/** JSON 본문 검증. 틀리면 첫 이유로 400 */
export async function readBody<T>(req: Request, schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: { message: string }[] } } }): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ExtError("요청 형식이 맞지 않아요");
  }
  const r = schema.safeParse(raw);
  if (!r.success) throw new ExtError(r.error.issues[0]?.message ?? "요청 형식이 맞지 않아요");
  return r.data;
}
