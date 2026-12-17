import "server-only";
import { createHash } from "node:crypto";
import { checkDocFile, DOC_MAX_PAGES, planPlacements, signProblem, summarizeUses, type MarkKind, type MarkRef, type PlacementInput } from "@/lib/signing";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/server/db";
import { newStoredKey, putSubmission, readStoredFile, submissionStored, submissionsOnS3, submissionUploadUrl } from "@/server/drafting/storage";
import type { CurrentUser } from "@/server/session";
import { inspectPdf, PdfProblem, stampPdf } from "./stamp";

// 날인할 문서(SignDoc)는 여기서만 만들고 바꾼다. 모두 내 회사 것만.
// 올리기: startDocUpload(행 + 올릴 주소) → 브라우저가 PUT → finishDocUpload(크기·해시 확인 + PDF 열어 보기)
// 놓은 것 저장·날인·다시 날인은 문서 행을 잠그고 version이 화면에서 연 판과 같을 때만

export type DocResult = { ok: true; id: string; version?: number } | { ok: false; message: string };
export type UploadTarget = { ok: true; docId: string; url: string; headers: Record<string, string> } | { ok: false; message: string };

const NO_DOC = "문서를 찾지 못했어요. 새로고침해 주세요";
const CHANGED = "그 사이 다른 사람이 이 문서를 바꿨어요. 새로고침한 뒤 다시 해 주세요";
const MAX_DOCS = 500;

class Refused extends Error {
  constructor(readonly msg: string) {
    super(msg);
  }
}
const refuse = (msg: string): never => {
  throw new Refused(msg);
};
async function guarded(fn: () => Promise<DocResult>): Promise<DocResult> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Refused || e instanceof PdfProblem) return { ok: false, message: e.message };
    throw e;
  }
}

const cleanName = (name: string) => (name.split(/[\\/]/).pop() ?? "").replace(/\p{Cc}/gu, "").normalize("NFC").trim().slice(0, 200);

// ── 목록 ─────────────────────────────

export type DocListItem = {
  id: string;
  fileName: string;
  status: "draft" | "signed";
  pageCount: number | null;
  createdByName: string | null;
  uploadedAt: Date;
  signedAt: Date | null;
  marks: { kind: MarkKind; ownerName: string | null; mine: boolean }[];
};

export async function listDocs(me: CurrentUser): Promise<DocListItem[]> {
  const rows = await prisma.signDoc.findMany({
    where: { companyId: me.companyId, uploadedAt: { not: null }, removedAt: null },
    orderBy: { uploadedAt: "desc" },
    take: MAX_DOCS,
    select: {
      id: true,
      fileName: true,
      status: true,
      pageCount: true,
      uploadedAt: true,
      createdBy: { select: { name: true, email: true } },
      results: { orderBy: { signedAt: "desc" }, take: 1, select: { signedAt: true } },
      placements: { select: { mark: { select: { id: true, kind: true, ownerId: true, owner: { select: { name: true, email: true } } } } } },
    },
  });
  return rows.map((d) => {
    const seen = new Set<string>();
    const marks: DocListItem["marks"] = [];
    for (const p of d.placements) {
      const key = `${p.mark.kind}:${p.mark.ownerId ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      marks.push({ kind: p.mark.kind, ownerName: p.mark.owner?.name ?? p.mark.owner?.email ?? null, mine: p.mark.ownerId === me.id });
    }
    return {
      id: d.id,
      fileName: d.fileName,
      status: d.status,
      pageCount: d.pageCount,
      createdByName: d.createdBy?.name ?? d.createdBy?.email ?? null,
      uploadedAt: d.uploadedAt!,
      signedAt: d.status === "signed" ? (d.results[0]?.signedAt ?? null) : null,
      marks,
    };
  });
}

// ── 올리기 ─────────────────────────────

export async function startDocUpload(me: CurrentUser, info: { fileName: string; size: number; sha256: string }): Promise<UploadTarget> {
  const fileName = cleanName(info.fileName);
  const bad = checkDocFile(fileName, info.size);
  if (bad) return { ok: false, message: bad };
  const count = await prisma.signDoc.count({ where: { companyId: me.companyId, uploadedAt: { not: null }, removedAt: null } });
  if (count >= MAX_DOCS) return { ok: false, message: `문서는 ${MAX_DOCS}개까지 둘 수 있어요. 다 쓴 문서를 목록에서 빼 주세요` };
  const fileKey = newStoredKey("sign-docs", "pdf");
  const doc = await prisma.signDoc.create({
    data: { companyId: me.companyId, fileName, fileKey, size: info.size, sha256: info.sha256, createdById: me.id },
    select: { id: true },
  });
  const target = submissionsOnS3() ? await submissionUploadUrl(fileKey, info.sha256) : { url: `/api/sign-docs/${doc.id}`, headers: {} };
  return { ok: true, docId: doc.id, ...target };
}

/** 내가 올리는 중인 문서 (로컬 저장소로 받을 때) */
export function pendingDocUpload(me: CurrentUser, docId: string) {
  return prisma.signDoc.findFirst({ where: { id: docId, companyId: me.companyId, createdById: me.id, uploadedAt: null }, select: { fileKey: true, size: true, sha256: true } });
}

export async function finishDocUpload(me: CurrentUser, docId: string): Promise<DocResult> {
  const doc = await prisma.signDoc.findFirst({ where: { id: docId, companyId: me.companyId, createdById: me.id }, select: { fileKey: true, size: true, sha256: true, uploadedAt: true } });
  if (!doc) return { ok: false, message: NO_DOC };
  if (doc.uploadedAt) return { ok: true, id: docId };
  if (!(await submissionStored(doc.fileKey, doc))) return { ok: false, message: "파일이 제대로 올라가지 않았어요. 다시 올려 주세요" };
  return guarded(async () => {
    const { pageCount } = await inspectPdf(await readStoredFile(doc.fileKey));
    if (pageCount > DOC_MAX_PAGES) refuse(`${DOC_MAX_PAGES}쪽까지 날인할 수 있어요. 필요한 쪽만 PDF로 다시 저장해 주세요`);
    await prisma.signDoc.update({ where: { id: docId }, data: { pageCount, uploadedAt: new Date() } });
    return { ok: true, id: docId };
  });
}

export async function removeDoc(me: CurrentUser, docId: string): Promise<DocResult> {
  const n = await prisma.signDoc.updateMany({ where: { id: docId, companyId: me.companyId, uploadedAt: { not: null }, removedAt: null }, data: { removedAt: new Date() } });
  return n.count ? { ok: true, id: docId } : { ok: false, message: NO_DOC };
}

// ── 편집 화면 ─────────────────────────────

export type EditorMark = { id: string; kind: MarkKind; ownerId: string | null; ownerName: string | null; width: number; height: number; retired: boolean; usable: boolean };
export type EditorPlacement = { id: string; markId: string; page: number; x: number; y: number; w: number; h: number };
export type EditorDoc = {
  id: string;
  fileName: string;
  status: "draft" | "signed";
  version: number;
  pageCount: number;
  createdByName: string | null;
  uploadedAt: Date;
  latestResult: { id: string; signedAt: Date; signedByName: string | null } | null;
  placements: EditorPlacement[];
  marks: EditorMark[];
};

const markRef = (m: { id: string; kind: MarkKind; ownerId: string | null; retiredAt: Date | null }): MarkRef => m;

export async function editorDoc(me: CurrentUser, docId: string): Promise<EditorDoc | null> {
  const [doc, active] = await Promise.all([
    prisma.signDoc.findFirst({
      where: { id: docId, companyId: me.companyId, uploadedAt: { not: null }, removedAt: null },
      select: {
        id: true,
        fileName: true,
        status: true,
        version: true,
        pageCount: true,
        uploadedAt: true,
        createdBy: { select: { name: true, email: true } },
        results: { orderBy: { signedAt: "desc" }, take: 1, select: { id: true, signedAt: true, signedBy: { select: { name: true, email: true } } } },
        placements: { orderBy: { createdAt: "asc" }, select: { id: true, markId: true, page: true, x: true, y: true, w: true, h: true } },
      },
    }),
    prisma.signMark.findMany({
      where: { companyId: me.companyId, retiredAt: null, OR: [{ ownerId: me.id, kind: { in: ["signature", "stamp"] } }, { kind: "corp_seal", ownerId: null }] },
      select: { id: true },
    }),
  ]);
  if (!doc) return null;
  const ids = [...new Set([...doc.placements.map((p) => p.markId), ...active.map((m) => m.id)])];
  const marks = await prisma.signMark.findMany({
    where: { id: { in: ids }, companyId: me.companyId },
    select: { id: true, kind: true, ownerId: true, width: true, height: true, retiredAt: true, owner: { select: { name: true, email: true } } },
  });
  const r = doc.results[0];
  return {
    id: doc.id,
    fileName: doc.fileName,
    status: doc.status,
    version: doc.version,
    pageCount: doc.pageCount ?? 1,
    createdByName: doc.createdBy?.name ?? doc.createdBy?.email ?? null,
    uploadedAt: doc.uploadedAt!,
    latestResult: r ? { id: r.id, signedAt: r.signedAt, signedByName: r.signedBy?.name ?? r.signedBy?.email ?? null } : null,
    placements: doc.placements,
    marks: marks.map((m) => ({
      id: m.id,
      kind: m.kind,
      ownerId: m.ownerId,
      ownerName: m.owner?.name ?? m.owner?.email ?? null,
      width: m.width,
      height: m.height,
      retired: !!m.retiredAt,
      usable: !m.retiredAt && (m.kind === "corp_seal" ? m.ownerId === null : m.ownerId === me.id),
    })),
  };
}

/** 문서 행을 잠그고 화면에서 연 판인지 본다 */
async function lockDoc(tx: Prisma.TransactionClient, me: CurrentUser, docId: string, version: number) {
  await tx.$queryRaw`SELECT id FROM "SignDoc" WHERE id = ${docId} AND "companyId" = ${me.companyId} FOR UPDATE`;
  const doc = await tx.signDoc.findFirst({
    where: { id: docId, companyId: me.companyId, uploadedAt: { not: null }, removedAt: null },
    select: { id: true, status: true, version: true, pageCount: true, fileKey: true },
  });
  if (!doc) refuse(NO_DOC);
  if (doc!.version !== version) refuse(CHANGED);
  return doc!;
}

/** 놓은 것을 화면 목록대로 맞춘다. 내 것·법인 도장만 바뀌고 남의 서명은 그대로 */
async function applyPlacements(tx: Prisma.TransactionClient, me: CurrentUser, docId: string, pageCount: number, items: PlacementInput[]) {
  const existing = await tx.signPlacement.findMany({ where: { docId }, select: { id: true, markId: true, page: true, x: true, y: true, w: true, h: true, placedById: true } });
  const markIds = [...new Set([...existing.map((p) => p.markId), ...items.map((p) => p.markId)])];
  const marks = await tx.signMark.findMany({ where: { id: { in: markIds }, companyId: me.companyId }, select: { id: true, kind: true, ownerId: true, retiredAt: true } });
  const plan = planPlacements(existing, items, new Map(marks.map((m) => [m.id, markRef(m)])), me.id, pageCount);
  if (!plan.ok) refuse(plan.message);
  if (!plan.ok) return;
  if (plan.remove.length) await tx.signPlacement.deleteMany({ where: { docId, id: { in: plan.remove } } });
  for (const u of plan.update) await tx.signPlacement.update({ where: { id: u.id }, data: { page: u.page, x: u.x, y: u.y, w: u.w, h: u.h, placedById: me.id } });
  if (plan.create.length) await tx.signPlacement.createMany({ data: plan.create.map((c) => ({ ...c, docId, placedById: me.id })) });
}

export function savePlacements(me: CurrentUser, docId: string, version: number, items: PlacementInput[]): Promise<DocResult> {
  return guarded(() =>
    prisma.$transaction(async (tx) => {
      const doc = await lockDoc(tx, me, docId, version);
      if (doc.status !== "draft") refuse("날인을 마친 문서예요. 고치려면 다시 날인하기를 눌러 주세요");
      await applyPlacements(tx, me, docId, doc.pageCount ?? 1, items);
      const next = await tx.signDoc.update({ where: { id: docId }, data: { version: { increment: 1 } }, select: { version: true } });
      return { ok: true, id: docId, version: next.version };
    }),
  );
}

/**
 * 날인: 놓은 것을 저장하고 → 원본 위에 찍은 새 PDF를 만들어 → 결과·사용 기록을 남기고 잠근다.
 * PDF를 만드는 동안 잠그지 않도록 두 번 나눈다: ① 저장(+version) ② 만든 뒤 version이 그대로일 때만 기록
 */
export async function signDoc(me: CurrentUser, docId: string, version: number, items: PlacementInput[]): Promise<DocResult> {
  const saved = await savePlacements(me, docId, version, items);
  if (!saved.ok) return saved;
  const v = saved.version!;

  return guarded(async () => {
    const doc = await prisma.signDoc.findFirst({
      where: { id: docId, companyId: me.companyId },
      select: { fileKey: true, version: true, placements: { select: { markId: true, page: true, x: true, y: true, w: true, h: true } } },
    });
    if (!doc) refuse(NO_DOC);
    if (doc!.version !== v) refuse(CHANGED);
    const placements = doc!.placements;
    const marks = await prisma.signMark.findMany({ where: { id: { in: [...new Set(placements.map((p) => p.markId))] }, companyId: me.companyId }, select: { id: true, kind: true, ownerId: true, retiredAt: true, fileKey: true } });
    const problem = signProblem(placements, new Map(marks.map((m) => [m.id, markRef(m)])));
    if (problem) refuse(problem);

    const images = new Map(await Promise.all(marks.map(async (m) => [m.id, await readStoredFile(m.fileKey)] as const)));
    const out = await stampPdf(await readStoredFile(doc!.fileKey), placements, images);
    const sha256 = createHash("sha256").update(out).digest("hex");
    const fileKey = newStoredKey("sign-docs", "pdf");
    await putSubmission(fileKey, out, sha256);

    return prisma.$transaction(async (tx): Promise<DocResult> => {
      const locked = await lockDoc(tx, me, docId, v);
      if (locked.status !== "draft") refuse("이미 날인을 마친 문서예요");
      const result = await tx.signDocResult.create({ data: { docId, fileKey, size: out.length, sha256, signedById: me.id }, select: { id: true } });
      await tx.signMarkUse.createMany({ data: summarizeUses(placements).map((u) => ({ ...u, docId, resultId: result.id, actorId: me.id })) });
      const next = await tx.signDoc.update({ where: { id: docId }, data: { status: "signed", version: { increment: 1 } }, select: { version: true } });
      return { ok: true, id: docId, version: next.version };
    });
  });
}

/** 다시 날인하기: 잠금을 풀고 놓은 것을 고칠 수 있게. 이전 결과 PDF는 남는다 */
export function reopenDoc(me: CurrentUser, docId: string, version: number): Promise<DocResult> {
  return guarded(() =>
    prisma.$transaction(async (tx) => {
      const doc = await lockDoc(tx, me, docId, version);
      if (doc.status !== "signed") return { ok: true, id: docId, version: doc.version };
      const next = await tx.signDoc.update({ where: { id: docId }, data: { status: "draft", version: { increment: 1 } }, select: { version: true } });
      return { ok: true, id: docId, version: next.version };
    }),
  );
}

/** 받을 파일: 원본 또는 가장 최근 날인 결과 (같은 회사만) */
export async function docFile(me: CurrentUser, docId: string, which: "original" | "signed"): Promise<{ fileKey: string; fileName: string } | null> {
  const doc = await prisma.signDoc.findFirst({
    where: { id: docId, companyId: me.companyId, uploadedAt: { not: null } },
    select: { fileName: true, fileKey: true, results: { orderBy: { signedAt: "desc" }, take: 1, select: { fileKey: true } } },
  });
  if (!doc) return null;
  if (which === "original") return { fileKey: doc.fileKey, fileName: doc.fileName };
  const r = doc.results[0];
  return r ? { fileKey: r.fileKey, fileName: doc.fileName.replace(/\.pdf$/i, "") + "_날인.pdf" } : null;
}
