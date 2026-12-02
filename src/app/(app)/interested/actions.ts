"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/server/db";
import { requireUser } from "@/server/session";
import { transition } from "@/server/applications";
import { kstDayStart } from "@/lib/kst";
import { EXPIRED_REASON } from "@/lib/interested";
import type { ActionState } from "@/app/(app)/applications/actions";

const Ids = z.array(z.string().min(1).max(64)).min(1).max(200);

/**
 * 마감 지난 관심 공고 정리 = 제외(사유 고정). 화면이 보낸 id 중 내 회사 + 아직 관심 + 마감 지난 것만 바꾼다.
 * 상태 변경은 transition()으로 (기록이 남고, 그 사이 누가 바꿨으면 건너뛴다)
 */
export async function clearExpired(ids: string[], _prev: ActionState): Promise<ActionState> {
  const me = await requireUser();
  const parsed = Ids.safeParse(ids);
  if (!parsed.success) return { ok: false, message: "요청이 올바르지 않아요" };
  const targets = await prisma.application.findMany({
    where: { id: { in: parsed.data }, companyId: me.companyId, status: "interested", announcement: { applyEnd: { lt: kstDayStart(new Date()) } } },
    select: { id: true },
  });
  let done = 0;
  for (const t of targets) {
    const r = await transition(t.id, "excluded", { userId: me.id, companyId: me.companyId, reason: EXPIRED_REASON, expectFrom: "interested" });
    if (r.ok) done++;
  }
  revalidatePath("/", "layout");
  if (!done) return { ok: false, message: "정리할 공고가 없어요. 그 사이 다른 사람이 바꿨을 수 있어요" };
  const skipped = parsed.data.length - done;
  return { ok: true, message: `${done}건을 정리했어요${skipped ? ` · ${skipped}건은 그 사이 바뀌어 그대로 뒀어요` : ""}` };
}
