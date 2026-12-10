"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireUser } from "@/server/session";
import { issueExtensionToken, revokeExtensionToken } from "@/server/extension/auth";
import { browserLabel } from "@/lib/extension";

/** /extension/connect의 "연결": 토큰을 만들어 화면(→ 확장)에 한 번만 넘긴다. 화면에 그대로 보여 주지 않는다 */
export async function connectExtension(userAgent: string): Promise<{ token: string; user: { name: string | null; companyName: string } }> {
  const me = await requireUser();
  const [token, company] = await Promise.all([issueExtensionToken(me.id, browserLabel(userAgent)), prisma.company.findUniqueOrThrow({ where: { id: me.companyId }, select: { name: true } })]);
  revalidatePath("/company");
  return { token, user: { name: me.name, companyName: company.name } };
}

/** 연결 끊기 (내 브라우저만) */
export async function revokeExtension(fd: FormData): Promise<void> {
  const me = await requireUser();
  await revokeExtensionToken(me.id, String(fd.get("id") ?? ""));
  revalidatePath("/company");
}

/** 사이트에서 고쳐 둔 칸 연결 지우기 (회사 공용) */
export async function clearSiteMaps(fd: FormData): Promise<void> {
  const me = await requireUser();
  await prisma.webFormMap.deleteMany({ where: { companyId: me.companyId, host: String(fd.get("host") ?? "") } });
  revalidatePath("/company");
}
