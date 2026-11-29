import "server-only";
import { prisma } from "@/server/db";
import { setStatus } from "@/server/matching/run";
import { ensureDraft } from "@/server/drafting/run";
import { runInBackground } from "@/server/jobs/background";
import { kstDayStart } from "@/lib/kst";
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
 * - submitted: 리뷰에서 올 때만 제출일을 정한다. 결과·취소를 되돌리면 제출일은 그대로, 결과일은 지운다
 * - review: 리뷰 요청 Slack (응답 뒤, Slack 설정이 있을 때만)
 */
export async function transition(applicationId: string, to: ApplicationStatus, opts: TransitionOpts): Promise<TransitionResult> {
  const app = await prisma.application.findFirst({ where: { id: applicationId, companyId: opts.companyId }, select: { status: true, ownerId: true, announcement: { select: { recordOnly: true } } } });
  if (!app) return { ok: false, message: "공고를 찾지 못했어요" };
  if (opts.expectFrom && app.status !== opts.expectFrom) return { ok: false, message: "그 사이 다른 사람이 상태를 바꿨어요" };
  const check = checkTransition(app.status, to, opts.reason ?? undefined);
  if (!check.ok) return { ok: false, message: check.error };
  if (app.announcement.recordOnly && !isTracked(to)) return { ok: false, message: "밖에서 낸 지원의 기록이라 제출 전으로 되돌릴 수 없어요. 잘못 넣었으면 취소·포기로 표시해 주세요" };
  const today = kstDayStart(new Date());
  const data =
    to === "submitted"
      ? isTracked(app.status)
        ? { resultAt: null }
        : (opts.submission ?? { submittedAt: today, submittedById: opts.userId })
      : to === "result_pass" || to === "result_fail"
        ? (opts.result ?? { resultAt: today })
        : undefined;
  try {
    await setStatus(applicationId, app.status, to, { reason: opts.reason ?? null, userId: opts.userId, data, trackingVersion: opts.trackingVersion });
  } catch {
    return { ok: false, message: "그 사이 다른 사람이 상태를 바꿨어요. 새로고침해 주세요" };
  }
  if (to === "drafting") {
    if (!app.ownerId) await prisma.application.update({ where: { id: applicationId }, data: { ownerId: opts.userId } });
    const draftId = await ensureDraft(applicationId, opts.userId);
    if (draftId) await runInBackground({ kind: "draft-run", draftId });
  }
  if (to === "review" && app.status === "drafting") {
    await runInBackground({ kind: "review-request", applicationId, userId: opts.userId });
  }
  return { ok: true, from: app.status };
}
