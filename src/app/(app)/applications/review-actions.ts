"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireUser } from "@/server/session";
import { submitFacts } from "@/server/reviewState";
import { addReviewer, cancelReview, declineReview, delegateReview, requestReview, reviewDialogData, setOwner, submitVerdict, type ReviewDialogData, type ReviewResult } from "@/server/reviews";
import { submitNeedsReason } from "@/lib/review";

export type ReviewActionState = { ok: boolean; message?: string };

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "") || null;

/** 실패해도 새로 그린다 ("그 사이 내용이 바뀌었어요" 다음에 바뀐 내용이 보이게) */
function done(r: ReviewResult): ReviewActionState {
  revalidatePath("/", "layout");
  return r;
}

export async function loadReviewDialog(applicationId: string): Promise<ReviewDialogData | null> {
  return reviewDialogData(await requireUser(), String(applicationId));
}

export async function sendReviewRequest(applicationId: string, fd: FormData): Promise<ReviewActionState> {
  const me = await requireUser();
  return done(await requestReview(me, String(applicationId), { reviewerIds: fd.getAll("reviewerIds").map(String), message: text(fd.get("message"), 2000), due: text(fd.get("due"), 10) }));
}

export async function sendVerdict(requestId: string, verdict: string, seen: string, fd: FormData): Promise<ReviewActionState> {
  const me = await requireUser();
  if (verdict !== "approved" && verdict !== "changes") return { ok: false, message: "리뷰 결과를 골라 주세요" };
  return done(await submitVerdict(me, String(requestId), { verdict, seen: String(seen), summary: text(fd.get("summary"), 2000) }));
}

export async function sendDecline(requestId: string, fd: FormData): Promise<ReviewActionState> {
  return done(await declineReview(await requireUser(), String(requestId), text(fd.get("summary"), 1000)));
}

export async function sendDelegate(requestId: string, fd: FormData): Promise<ReviewActionState> {
  const toId = String(fd.get("toId") ?? "");
  if (!toId) return { ok: false, message: "넘겨받을 사람을 골라 주세요" };
  return done(await delegateReview(await requireUser(), String(requestId), toId, text(fd.get("note"), 1000)));
}

export async function addReviewerAction(applicationId: string, userId: string): Promise<ReviewActionState> {
  return done(await addReviewer(await requireUser(), String(applicationId), String(userId)));
}

/** requestId가 null이면 남은 리뷰를 모두 그만 받는다 */
export async function cancelReviewAction(applicationId: string, requestId: string | null): Promise<ReviewActionState> {
  return done(await cancelReview(await requireUser(), String(applicationId), requestId === null ? null : String(requestId)));
}

export async function setOwnerAction(applicationId: string, ownerId: string): Promise<ReviewActionState> {
  return done(await setOwner(await requireUser(), String(applicationId), String(ownerId)));
}

export type SubmitCheckData = Awaited<ReturnType<typeof submitFacts>> & { needsReason: boolean };

/** 제출 전 확인. 창을 열 때마다 새로 읽는다 */
export async function loadSubmitCheck(applicationId: string): Promise<SubmitCheckData | null> {
  const me = await requireUser();
  const app = await prisma.application.findFirst({ where: { id: String(applicationId), companyId: me.companyId }, select: { id: true, status: true } });
  if (!app) return null;
  const facts = await submitFacts(prisma, app.id, app.status);
  return { ...facts, needsReason: submitNeedsReason(app.status, facts.phase) };
}
