import "server-only";
import { prisma } from "@/server/db";
import { setStatus } from "@/server/matching/run";
import { ensureDraft } from "@/server/drafting/run";
import { runInBackground } from "@/server/jobs/background";
import { kstDayStart } from "@/lib/kst";
import { submitFactsText, submitNeedsReason } from "@/lib/review";
import { lockApplication, submitFacts } from "@/server/reviewState";
import { notifyCanceled } from "@/server/reviews";
import { checkTransition, isTracked } from "@/lib/transitions";
import type { ApplicationStatus } from "@/lib/status";

/** 제출할 때 사람이 확인한 정보. 제출일은 KST 자정 */
export type SubmissionInput = { submittedAt: Date; submittedById: string | null; submitMethod: string | null; receiptNo: string | null; agencyContact: string | null };
/** 최종 결과. 상태와 한 번에 저장한다 */
export type ResultInput = { resultAt: Date; awardText: string | null; resultNote: string | null; lessonNote: string | null };

export type TransitionOpts = {
  userId: string;
  companyId: string;
  reason?: string | null;
  expectFrom?: ApplicationStatus;
  /** 리뷰 중 → 제출 완료일 때만. 없으면(보드) 오늘·바꾼 사람 */
  submission?: SubmissionInput;
  /** 선정·미선정일 때만. 없으면 결과일은 오늘 */
  result?: ResultInput;
  trackingVersion?: number;
};

export type TransitionResult = { ok: true; from: ApplicationStatus } | { ok: false; message: string };

/**
 * 상태 변경 + 따라오는 일. 상태 버튼·보드 드래그가 같이 쓴다 (서버에서만 검증)
 * - drafting: 담당자 없으면 바꾼 사람, 초안이 없으면 만들기(응답 뒤)
 * - applying(지원 중): 담당자 없으면 바꾼 사람. 초안은 만들지 않는다
 * - submitted: 제출 전에서 올 때만 제출일을 정하고 리뷰·빈 칸 같은 사실을 기록에 남긴다. 승인이 끝나지 않았으면 사유 필수.
 *   결과·취소를 되돌리면 제출일은 그대로, 결과일은 지운다
 * - review: 초안 작성 중에서는 바꿀 수 없다 (리뷰 요청 = reviews.ts의 requestReview()로만)
 * - 리뷰 중에서 벗어나면 답하지 않은 리뷰가 취소된다 (setStatus)
 */
export async function transition(applicationId: string, to: ApplicationStatus, opts: TransitionOpts): Promise<TransitionResult> {
  const app = await prisma.application.findFirst({ where: { id: applicationId, companyId: opts.companyId }, select: { status: true, ownerId: true, announcement: { select: { recordOnly: true } } } });
  if (!app) return { ok: false, message: "공고를 찾지 못했어요" };
  if (opts.expectFrom && app.status !== opts.expectFrom) return { ok: false, message: "그 사이 다른 사람이 상태를 바꿨어요" };
  const check = checkTransition(app.status, to, opts.reason ?? undefined);
  if (!check.ok) return { ok: false, message: check.error };
  if (app.status === "drafting" && to === "review") return { ok: false, message: "리뷰어를 정해서 리뷰를 요청해 주세요" };
  // 직접 넣은 지원 중 공고는 지원하지 않기(제외)만 된다
  if (app.announcement.recordOnly && app.status === "applying" && to !== "submitted" && to !== "excluded") return { ok: false, message: "Kairos에 없는 공고라 초안을 쓸 수 없어요. 지원하지 않으면 \"지원하지 않기\"를 골라 주세요" };
  if (app.announcement.recordOnly && app.status !== "applying" && !isTracked(to)) return { ok: false, message: "밖에서 낸 지원의 기록이라 제출 전으로 되돌릴 수 없어요. 잘못 넣었으면 취소·포기로 표시해 주세요" };
  const today = kstDayStart(new Date());
  const data =
    to === "submitted"
      ? isTracked(app.status)
        ? { resultAt: null }
        : (opts.submission ?? { submittedAt: today, submittedById: opts.userId })
      : to === "result_pass" || to === "result_fail"
        ? (opts.result ?? { resultAt: today })
        : undefined;
  let canceled: string[] = [];
  try {
    if (to === "submitted" && !isTracked(app.status)) {
      // 확인과 저장 사이에 리뷰 결과나 새 초안이 끼어들지 않게 잠그고 본다
      const r = await prisma.$transaction(async (tx) => {
        await lockApplication(tx, applicationId);
        const facts = await submitFacts(tx, applicationId, app.status);
        const why = opts.reason?.trim();
        if (submitNeedsReason(app.status, facts.phase) && !why) return null;
        return setStatus(applicationId, app.status, to, { reason: [why, submitFactsText(facts)].filter(Boolean).join(" — "), userId: opts.userId, data, tx });
      });
      if (!r) return { ok: false, message: "아직 승인이 끝나지 않았어요. 그래도 제출한 이유를 적어 주세요" };
      canceled = r.canceledReviews;
    } else {
      canceled = (await setStatus(applicationId, app.status, to, { reason: opts.reason ?? null, userId: opts.userId, data, trackingVersion: opts.trackingVersion })).canceledReviews;
    }
  } catch {
    return { ok: false, message: "그 사이 다른 사람이 상태를 바꿨어요. 새로고침해 주세요" };
  }
  if (to === "applying" && !app.ownerId) await prisma.application.update({ where: { id: applicationId }, data: { ownerId: opts.userId } });
  if (to === "drafting") {
    if (!app.ownerId) await prisma.application.update({ where: { id: applicationId }, data: { ownerId: opts.userId } });
    const draftId = await ensureDraft(applicationId, opts.userId);
    if (draftId) await runInBackground({ kind: "draft-run", draftId });
  }
  await notifyCanceled(canceled, opts.userId);
  return { ok: true, from: app.status };
}
