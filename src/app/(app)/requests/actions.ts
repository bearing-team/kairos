"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/session";
import { createRequest, isReviewRequest, updateRequest } from "@/server/requests";
import { declineReview } from "@/server/reviews";
import { isHelpKind, type RequestAction } from "@/lib/requests";

/** confirm이면 한 번 물어본 뒤 confirmed로 다시 부른다 */
export type RequestActionState = { ok: boolean; message: string; errors?: Record<string, string>; confirm?: boolean };

const SendSchema = z.object({
  toId: z.string().min(1, "받는 사람을 골라 주세요"),
  kind: z.string().refine(isHelpKind, "요청 종류를 골라 주세요"),
  sectionId: z.string().optional(),
  message: z.string().trim().min(1, "무엇을 부탁하는지 한 줄 남겨 주세요").max(2000, "2000자까지 쓸 수 있어요"),
  due: z.string().optional(),
});

export async function sendRequest(applicationId: string, fd: FormData): Promise<RequestActionState> {
  const me = await requireUser();
  const parsed = SendSchema.safeParse({
    toId: fd.get("toId") ?? "",
    kind: fd.get("kind") ?? "",
    sectionId: fd.get("sectionId") || undefined,
    message: fd.get("message") ?? "",
    due: fd.get("due") || undefined,
  });
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message;
    return { ok: false, message: "입력을 확인해 주세요", errors };
  }
  const d = parsed.data;
  const r = await createRequest(me, {
    applicationId,
    toId: d.toId,
    kind: d.kind as Parameters<typeof createRequest>[1]["kind"],
    sectionId: d.sectionId ?? null,
    message: d.message,
    due: d.due ?? null,
  });
  if (!r.ok) return { ok: false, message: r.message };
  revalidatePath("/", "layout");
  return { ok: true, message: "요청을 보냈어요" };
}

/** due: 다시 열 때만 쓰는 새 기한(YYYY-MM-DD, 선택) */
export async function respondRequest(id: string, action: RequestAction, reply?: string, confirmed = false, due?: string): Promise<RequestActionState> {
  const me = await requireUser();
  if (!["done", "declined", "canceled", "reopen"].includes(action)) return { ok: false, message: "요청이 올바르지 않아요. 새로고침해 주세요" };
  const text = reply?.trim().slice(0, 1000) || null;
  // 리뷰 요청은 거절만 여기서 한다 (결과는 초안 화면의 리뷰 바에서)
  const r = action === "declined" && (await isReviewRequest(me, id)) ? await declineReview(me, id, text) : await updateRequest(me, id, action, text, confirmed === true, typeof due === "string" && due ? due : null);
  if (!r.ok) return { ok: false, message: r.message, confirm: "confirm" in r && r.confirm === true };
  revalidatePath("/", "layout");
  return { ok: true, message: { done: "완료로 표시했어요", declined: "거절했어요", canceled: "요청을 취소했어요", reopen: "다시 열었어요" }[action] };
}
