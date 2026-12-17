"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MARK_KINDS } from "@/lib/signing";
import { requireUser } from "@/server/session";
import { retireMyMark, saveMark, type MarkResult } from "@/server/signing/marks";

/** 서명·도장 이미지 저장 (브라우저가 만든 투명 PNG) */
export async function uploadMark(fd: FormData): Promise<MarkResult> {
  const me = await requireUser();
  const kind = z.enum(MARK_KINDS).safeParse(fd.get("kind"));
  const file = fd.get("image");
  if (!kind.success || !(file instanceof Blob)) return { ok: false, message: "이미지를 읽지 못했어요. 다시 해 주세요" };
  const r = await saveMark(me, kind.data, new Uint8Array(await file.arrayBuffer()));
  if (r.ok) revalidatePath("/company");
  return r;
}

export async function removeMyMark(kind: string): Promise<MarkResult> {
  const me = await requireUser();
  const k = z.enum(["signature", "stamp"]).safeParse(kind);
  if (!k.success) return { ok: false, message: "다시 해 주세요" };
  const r = await retireMyMark(me, k.data);
  revalidatePath("/company");
  return r;
}
