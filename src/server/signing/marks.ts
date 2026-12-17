import "server-only";
import { createHash } from "node:crypto";
import { MARK_MAX_BYTES, MARK_MAX_SIDE, pngSize, type MarkKind } from "@/lib/signing";
import { prisma } from "@/server/db";
import { newStoredKey, putSubmission } from "@/server/drafting/storage";
import type { CurrentUser } from "@/server/session";

// 서명·도장 이미지는 여기서만 저장한다. 개인 것(서명·도장)은 본인 것만, 법인 도장은 같은 회사 구성원 누구나 바꾼다.
// 바꾸면 이전 것은 retiredAt만 찍고 남긴다(이미 날인한 문서의 근거). 이미지는 LLM에 보내지 않는다.

export type MarkView = { id: string; kind: MarkKind; ownerId: string | null; width: number; height: number; createdAt: Date; createdByName: string | null };

const markSelect = { id: true, kind: true, ownerId: true, width: true, height: true, createdAt: true, createdBy: { select: { name: true, email: true } } } as const;
type MarkRow = { id: string; kind: MarkKind; ownerId: string | null; width: number; height: number; createdAt: Date; createdBy: { name: string | null; email: string | null } | null };
const toView = (m: MarkRow): MarkView => ({ id: m.id, kind: m.kind, ownerId: m.ownerId, width: m.width, height: m.height, createdAt: m.createdAt, createdByName: m.createdBy?.name ?? m.createdBy?.email ?? null });

/** 내가 지금 쓸 수 있는 표지: 내 서명·도장 + 법인 도장 */
export async function activeMarks(me: CurrentUser): Promise<{ signature: MarkView | null; stamp: MarkView | null; corp_seal: MarkView | null }> {
  const rows = await prisma.signMark.findMany({
    where: { companyId: me.companyId, retiredAt: null, OR: [{ ownerId: me.id, kind: { in: ["signature", "stamp"] } }, { kind: "corp_seal", ownerId: null }] },
    orderBy: { createdAt: "desc" },
    select: markSelect,
  });
  const pick = (kind: MarkKind) => {
    const r = rows.find((m) => m.kind === kind);
    return r ? toView(r) : null;
  };
  return { signature: pick("signature"), stamp: pick("stamp"), corp_seal: pick("corp_seal") };
}

export type SealUseView = { id: string; fileName: string; docId: string; actorName: string | null; pages: number[]; count: number; usedAt: Date };

/** 법인 도장 쓴 기록 (최근 순). 바꾸기 전 도장 기록도 같이 */
export async function corpSealUses(me: CurrentUser, take = 5): Promise<SealUseView[]> {
  const rows = await prisma.signMarkUse.findMany({
    where: { mark: { companyId: me.companyId, kind: "corp_seal" } },
    orderBy: { usedAt: "desc" },
    take,
    select: { id: true, pages: true, count: true, usedAt: true, doc: { select: { id: true, fileName: true } }, actor: { select: { name: true, email: true } } },
  });
  return rows.map((r) => ({ id: r.id, fileName: r.doc.fileName, docId: r.doc.id, actorName: r.actor?.name ?? r.actor?.email ?? null, pages: r.pages, count: r.count, usedAt: r.usedAt }));
}

export const retiredCorpSeals = (me: CurrentUser) => prisma.signMark.count({ where: { companyId: me.companyId, kind: "corp_seal", retiredAt: { not: null } } });

export type MarkResult = { ok: true } | { ok: false; message: string };

/** 새 이미지로 바꾼다 (처음이면 등록). 브라우저가 만든 투명 PNG만 */
export async function saveMark(me: CurrentUser, kind: MarkKind, png: Uint8Array): Promise<MarkResult> {
  if (png.length > MARK_MAX_BYTES) return { ok: false, message: "이미지가 너무 커요 (1MB까지). 더 작게 잘라 주세요" };
  const size = pngSize(png);
  if (!size) return { ok: false, message: "이미지를 읽지 못했어요. PNG·JPG로 다시 올려 주세요" };
  if (size.width > MARK_MAX_SIDE || size.height > MARK_MAX_SIDE) return { ok: false, message: `가로세로 ${MARK_MAX_SIDE}px까지예요` };

  const sha256 = createHash("sha256").update(png).digest("hex");
  const fileKey = newStoredKey("sign-marks", "png");
  await putSubmission(fileKey, png, sha256);

  const ownerId = kind === "corp_seal" ? null : me.id;
  await prisma.$transaction(async (tx) => {
    // 같은 자리(회사·종류·주인)의 바꾸기가 겹치지 않게 회사 행을 잠근다
    await tx.$queryRaw`SELECT id FROM "Company" WHERE id = ${me.companyId} FOR UPDATE`;
    await tx.signMark.updateMany({ where: { companyId: me.companyId, kind, ownerId, retiredAt: null }, data: { retiredAt: new Date() } });
    await tx.signMark.create({ data: { companyId: me.companyId, kind, ownerId, fileKey, size: png.length, sha256, width: size.width, height: size.height, createdById: me.id } });
  });
  return { ok: true };
}

/** 개인 서명·도장 지우기 (내 것만, 이전 것으로 남긴다). 법인 도장은 바꾸기만 한다 */
export async function retireMyMark(me: CurrentUser, kind: "signature" | "stamp"): Promise<MarkResult> {
  await prisma.signMark.updateMany({ where: { companyId: me.companyId, kind, ownerId: me.id, retiredAt: null }, data: { retiredAt: new Date() } });
  return { ok: true };
}

/** 이미지 보기: 같은 회사 것만 (문서 위에 놓인 남의 서명도 보여야 해서 회사 단위). 쓰기 권한과는 별개 */
export function markFile(me: CurrentUser, id: string) {
  return prisma.signMark.findFirst({ where: { id, companyId: me.companyId }, select: { fileKey: true, sha256: true } });
}
