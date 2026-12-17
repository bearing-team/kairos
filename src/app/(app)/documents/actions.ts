"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/session";
import { finishDocUpload, reopenDoc, removeDoc, savePlacements, signDoc, startDocUpload, type DocResult, type UploadTarget } from "@/server/signing/docs";

const Id = z.string().min(1).max(40);
const Version = z.number().int().min(0);
const FileInfo = z.object({ fileName: z.string().min(1).max(300), size: z.number().int().positive(), sha256: z.string().regex(/^[a-f0-9]{64}$/) });
const Placements = z
  .array(
    z.object({
      id: z.string().max(40).nullable().optional(),
      markId: z.string().min(1).max(40),
      page: z.number().int(),
      x: z.number(),
      y: z.number(),
      w: z.number(),
      h: z.number(),
    }),
  )
  .max(200);
const BAD: DocResult = { ok: false, message: "입력을 읽지 못했어요. 새로고침한 뒤 다시 해 주세요" };

export async function beginDocUpload(info: { fileName: string; size: number; sha256: string }): Promise<UploadTarget> {
  const me = await requireUser();
  const f = FileInfo.safeParse(info);
  if (!f.success) return { ok: false, message: "파일 정보를 읽지 못했어요. 파일 이름이 너무 길면 줄여 주세요" };
  return startDocUpload(me, f.data);
}

export async function completeDocUpload(docId: string): Promise<DocResult> {
  const me = await requireUser();
  const id = Id.safeParse(docId);
  if (!id.success) return BAD;
  const r = await finishDocUpload(me, id.data);
  if (r.ok) revalidatePath("/documents");
  return r;
}

type Input = { docId: string; version: number; placements: unknown };
function parse(input: Input) {
  const id = Id.safeParse(input.docId);
  const v = Version.safeParse(input.version);
  const p = Placements.safeParse(input.placements);
  return id.success && v.success && p.success ? { id: id.data, version: v.data, placements: p.data } : null;
}

export async function saveDocPlacements(input: Input): Promise<DocResult> {
  const me = await requireUser();
  const i = parse(input);
  if (!i) return BAD;
  const r = await savePlacements(me, i.id, i.version, i.placements);
  revalidatePath("/documents");
  return r;
}

export async function signDocument(input: Input): Promise<DocResult> {
  const me = await requireUser();
  const i = parse(input);
  if (!i) return BAD;
  const r = await signDoc(me, i.id, i.version, i.placements);
  revalidatePath("/documents");
  revalidatePath("/company");
  return r;
}

export async function reopenDocument(docId: string, version: number): Promise<DocResult> {
  const me = await requireUser();
  const id = Id.safeParse(docId);
  const v = Version.safeParse(version);
  if (!id.success || !v.success) return BAD;
  const r = await reopenDoc(me, id.data, v.data);
  revalidatePath("/documents");
  return r;
}

export async function removeDocument(docId: string): Promise<DocResult> {
  const me = await requireUser();
  const id = Id.safeParse(docId);
  if (!id.success) return BAD;
  const r = await removeDoc(me, id.data);
  revalidatePath("/documents");
  return r;
}
