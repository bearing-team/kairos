import { createHash } from "node:crypto";
import { prisma } from "@/server/db";

// session.ts(화면·액션)와 proxy.ts가 같은 기준으로 세션을 확인하게 여기 한 곳에 둔다.
// proxy에서도 쓰므로 server-only·next/headers를 넣지 않는다
export type CurrentUser = { id: string; name: string | null; email: string | null; companyId: string };

export const SESSION_COOKIE = "kairos_session";
export const tokenId = (token: string) => createHash("sha256").update(token).digest("hex");

/** 쿠키의 토큰으로 사용자를 찾는다. 없거나 끝난 세션, 소속 회사가 없는 계정이면 null */
export async function findSessionUser(token: string): Promise<CurrentUser | null> {
  const s = await prisma.session.findUnique({
    where: { id: tokenId(token) },
    select: { expiresAt: true, user: { select: { id: true, name: true, email: true, companyId: true } } },
  });
  if (!s || s.expiresAt < new Date() || !s.user.companyId) return null;
  return { ...s.user, companyId: s.user.companyId };
}
