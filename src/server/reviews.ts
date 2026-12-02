import "server-only";
import { prisma } from "@/server/db";
import { runInBackground } from "@/server/jobs/background";
import { setStatus } from "@/server/matching/run";
import { cancelOpenReviews, contentHash, latestRound, lockApplication, lockDraft, openComments, personName, type Db, type Round } from "@/server/reviewState";
import { defaultReviewDue, draftCounts, hasVerdict, reviewPhase, type ReviewVerdict } from "@/lib/review";
import { kstDateString } from "@/lib/kst";
import { handoffCancelNote } from "@/lib/activity";
import { parseDue } from "@/lib/requests";
import { isTracked } from "@/lib/transitions";
import { Prisma } from "@/generated/prisma/client";
import type { CurrentUser } from "@/server/session";

// 리뷰(차수·리뷰어·결과)와 담당자는 여기서만 바꾼다. 모두 내 회사 것만, 지원 행을 잠근 트랜잭션에서.
// Slack은 저장이 끝난 뒤에 보낸다

export type ReviewResult = { ok: true } | { ok: false; message: string };

class Refused extends Error {}
const refuse = (message: string): never => {
  throw new Refused(message);
};

const STALE_MS = 15 * 60 * 1000;

/** 잠그고 확인한 뒤 바꾼다. after는 저장이 끝난 뒤 보낼 알림 */
async function change(me: CurrentUser, applicationId: string, run: (tx: Db, app: LockedApp) => Promise<(() => Promise<void>) | void>): Promise<ReviewResult> {
  try {
    const after = await prisma.$transaction(async (tx) => {
      const mine = await tx.application.findFirst({ where: { id: applicationId, companyId: me.companyId }, select: { id: true } });
      if (!mine) return refuse("공고를 찾지 못했어요");
      await lockApplication(tx, applicationId);
      return run(tx, await loadApp(tx, applicationId));
    });
    await after?.();
    return { ok: true };
  } catch (e) {
    if (e instanceof Refused) return { ok: false, message: e.message };
    // 잠금 밖에서 바뀐 경우 (같은 차수가 두 번 만들어지는 것도 여기서 막힌다)
    if (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2002" || e.code === "P2025")) return { ok: false, message: "그 사이 내용이 바뀌었어요. 새로고침해 주세요" };
    throw e;
  }
}

function loadApp(tx: Db, id: string) {
  return tx.application.findUniqueOrThrow({
    where: { id },
    select: { id: true, companyId: true, status: true, ownerId: true, announcement: { select: { title: true } }, drafts: { orderBy: { version: "desc" }, take: 1, select: { id: true, status: true, updatedAt: true } } },
  });
}
type LockedApp = Awaited<ReturnType<typeof loadApp>>;

/** 가입한 같은 회사 구성원인지 */
async function assertMembers(tx: Db, companyId: string, ids: string[]) {
  const n = await tx.user.count({ where: { id: { in: ids }, companyId, passwordHash: { not: null } } });
  if (n !== ids.length) refuse("같은 회사 구성원만 고를 수 있어요");
}

const summaryLine = (title: string, message: string | null) => message || `‘${title}’ 초안을 리뷰해 주세요`;

/** 리뷰 요청 / 다시 리뷰 요청 = 새 차수. 처음이면 리뷰 중으로 바꾼다 (초안 작성 중 → 리뷰 중은 여기서만) */
export function requestReview(me: CurrentUser, applicationId: string, input: { reviewerIds: string[]; message: string | null; due: string | null }): Promise<ReviewResult> {
  return change(me, applicationId, async (tx, app) => {
    if (isTracked(app.status)) refuse("이미 제출한 지원이에요");
    if (app.status === "excluded") refuse("제외한 공고예요. 다시 검토하기를 먼저 눌러 주세요");
    const draft = app.drafts[0] ?? refuse("초안을 먼저 만들어 주세요");
    const sections = await tx.draftSection.findMany({ where: { draftId: draft.id }, select: { status: true, updatedAt: true } });
    const fresh = (d: Date) => Date.now() - d.getTime() < STALE_MS;
    if (((draft.status === "preparing" || draft.status === "generating") && fresh(draft.updatedAt)) || sections.some((s) => s.status === "generating" && fresh(s.updatedAt))) refuse("AI가 초안을 쓰는 중이에요. 끝나면 요청해 주세요");
    if (!sections.length) refuse("초안을 먼저 만들어 주세요");

    const ownerId = app.ownerId ?? me.id;
    const reviewerIds = [...new Set(input.reviewerIds)];
    if (!reviewerIds.length) refuse("리뷰어를 골라 주세요");
    if (reviewerIds.length > 10) refuse("리뷰어는 10명까지 고를 수 있어요");
    if (reviewerIds.includes(me.id)) refuse("리뷰를 요청하는 사람은 리뷰어가 될 수 없어요");
    if (reviewerIds.includes(ownerId)) refuse("담당자는 리뷰어가 될 수 없어요");
    await assertMembers(tx, app.companyId, reviewerIds);
    const due = parseDue(input.due, new Date());
    if (!due.ok) return refuse(due.message);
    const dueAt = due.at;

    const last = await latestRound(tx, app.id);
    if (app.status === "review" && reviewPhase(last, draft.id) === "waiting") refuse("아직 답하지 않은 리뷰어가 있어요. 리뷰어를 더하거나 남은 리뷰를 그만 받은 뒤 요청해 주세요");
    const canceled = await cancelOpenReviews(tx, app.id, me.id, "새 리뷰를 요청해 취소");

    const round = await tx.reviewRound.create({
      data: { applicationId: app.id, number: (last?.number ?? 0) + 1, draftId: draft.id, requestedById: me.id, message: input.message, dueAt },
      select: { id: true },
    });
    for (const toId of reviewerIds) {
      await tx.workRequest.create({
        data: {
          companyId: app.companyId,
          applicationId: app.id,
          kind: "review",
          fromId: me.id,
          toId,
          message: summaryLine(app.announcement.title, input.message),
          dueAt,
          roundId: round.id,
          events: { create: { userId: me.id, action: "sent" } },
        },
      });
    }
    await tx.application.update({ where: { id: app.id }, data: { ownerId, reviewerIds } });
    let status = app.status;
    if (status !== "drafting" && status !== "review") {
      await setStatus(app.id, status, "drafting", { userId: me.id, tx });
      status = "drafting";
    }
    if (status === "drafting") await setStatus(app.id, "drafting", "review", { userId: me.id, tx });

    return async () => {
      await notifyCanceled(canceled, me.id);
      await runInBackground({ kind: "review-round", roundId: round.id, toIds: reviewerIds });
    };
  });
}

export async function notifyCanceled(requestIds: string[], byId: string | null): Promise<void> {
  if (requestIds.length) await runInBackground({ kind: "review-canceled", requestIds, byId });
}

/** 지금 리뷰할 수 있는 마지막 차수 */
async function currentRound(tx: Db, app: LockedApp): Promise<Round> {
  if (app.status !== "review") refuse("리뷰 중인 공고가 아니에요");
  const round = (await latestRound(tx, app.id)) ?? refuse("리뷰를 먼저 요청해 주세요");
  if (round.draftId !== app.drafts[0]?.id) refuse("새 초안이 생겨서 다시 리뷰를 요청해야 해요");
  return round;
}

const syncReviewers = async (tx: Db, round: Round) => {
  const rows = await tx.workRequest.findMany({ where: { roundId: round.id, status: { not: "canceled" } }, orderBy: { createdAt: "asc" }, select: { toId: true } });
  await tx.application.update({ where: { id: round.applicationId }, data: { reviewerIds: rows.map((r) => r.toId) } });
};

/**
 * 이 차수에 toId의 리뷰 요청을 연다 (빠졌거나 거절했던 사람이면 다시 연다). 남긴 기록(event) id를 돌려준다.
 * 리뷰어 더하기와 넘기기가 같이 쓴다
 */
async function openReviewFor(tx: Db, me: CurrentUser, app: LockedApp, round: Round, toId: string, note: string | null): Promise<string> {
  if (toId === app.ownerId) refuse("담당자는 리뷰어가 될 수 없어요");
  await assertMembers(tx, app.companyId, [toId]);
  const prev = round.requests.find((r) => r.toId === toId);
  if (prev && prev.status !== "canceled" && prev.status !== "declined") refuse("이미 이 차수의 리뷰어예요");
  if (prev) {
    await tx.workRequest.update({
      where: { id: prev.id },
      data: { status: "open", fromId: me.id, verdict: null, reply: null, respondedAt: null, reviewedContent: Prisma.DbNull },
    });
    return (await tx.workRequestEvent.create({ data: { requestId: prev.id, userId: me.id, action: "reopened", note }, select: { id: true } })).id;
  }
  const created = await tx.workRequest.create({
    data: {
      companyId: app.companyId,
      applicationId: app.id,
      kind: "review",
      fromId: me.id,
      toId,
      message: summaryLine(app.announcement.title, round.message),
      dueAt: round.dueAt,
      roundId: round.id,
      events: { create: { userId: me.id, action: "sent", note } },
    },
    select: { events: { select: { id: true } } },
  });
  return created.events[0].id;
}

/** 진행 중인 차수에 리뷰어 더하기 (모두 거절했을 때도) */
export function addReviewer(me: CurrentUser, applicationId: string, toId: string): Promise<ReviewResult> {
  return change(me, applicationId, async (tx, app) => {
    const round = await currentRound(tx, app);
    const phase = reviewPhase(round, round.draftId);
    if (phase !== "waiting" && phase !== "stalled") refuse("모두 답했어요. 더 보려면 다시 리뷰를 요청해 주세요");
    if (toId === me.id) refuse("나를 리뷰어로 더할 수 없어요");
    await openReviewFor(tx, me, app, round, toId, null);
    await syncReviewers(tx, round);
    return () => runInBackground({ kind: "review-round", roundId: round.id, toIds: [toId] });
  });
}

/**
 * 리뷰 넘기기 (전자결재의 대결, Workday의 위임): 내가 답하지 않은 리뷰를 다른 구성원에게.
 * 내 요청은 취소되고 같은 차수에 그 사람의 요청이 열린다. 기한·차수 메시지는 그대로. 넘겨받은 사람에게만 알린다
 */
export async function delegateReview(me: CurrentUser, requestId: string, toId: string, note: string | null): Promise<ReviewResult> {
  const target = await myRequest(me, requestId);
  if (!target) return NOT_REVIEWER;
  return change(me, target.applicationId, async (tx, app) => {
    const round = await currentRound(tx, app);
    const mine = round.requests.find((x) => x.id === requestId) ?? refuse("다음 차수가 시작돼서 이 리뷰는 넘길 수 없어요");
    if (mine.status !== "open") refuse("이미 답했거나 끝난 리뷰예요");
    if (toId === me.id) refuse("넘겨받을 사람을 골라 주세요");
    const to = await tx.user.findFirst({ where: { id: toId, companyId: app.companyId }, select: { name: true, email: true } });
    await tx.workRequest.update({
      where: { id: mine.id, status: "open" },
      data: { status: "canceled", reply: note, respondedAt: new Date(), events: { create: { userId: me.id, action: "canceled", note: handoffCancelNote(personName(to), note) } } },
    });
    const eventId = await openReviewFor(tx, me, app, round, toId, note);
    await syncReviewers(tx, round);
    return () => runInBackground({ kind: "review-handoff", eventId });
  });
}

/** 답하지 않은 리뷰어 빼기. requestId가 없으면 남은 리뷰를 모두 그만 받는다 */
export function cancelReview(me: CurrentUser, applicationId: string, requestId: string | null): Promise<ReviewResult> {
  return change(me, applicationId, async (tx, app) => {
    const round = await currentRound(tx, app);
    let ids: string[];
    if (requestId) {
      const r = round.requests.find((x) => x.id === requestId) ?? refuse("리뷰 요청을 찾지 못했어요");
      if (r.status !== "open") refuse("이미 답한 리뷰어는 뺄 수 없어요");
      await tx.workRequest.update({ where: { id: r.id, status: "open" }, data: { status: "canceled", respondedAt: new Date(), events: { create: { userId: me.id, action: "canceled", note: "리뷰어에서 뺌" } } } });
      ids = [r.id];
    } else {
      ids = await cancelOpenReviews(tx, app.id, me.id, "남은 리뷰 그만 받기");
      if (!ids.length) refuse("답하지 않은 리뷰어가 없어요");
    }
    await syncReviewers(tx, round);
    return () => notifyCanceled(ids, me.id);
  });
}

const myRequest = (me: CurrentUser, requestId: string) =>
  prisma.workRequest.findFirst({ where: { id: requestId, companyId: me.companyId, toId: me.id, roundId: { not: null } }, select: { applicationId: true } });
const NOT_REVIEWER: ReviewResult = { ok: false, message: "리뷰를 요청받은 사람만 할 수 있어요" };

/**
 * 리뷰 결과 보내기·바꾸기. seen은 화면에서 본 내용의 해시.
 * 본문 저장도 같은 초안 행을 잠그므로, 확인한 내용과 저장하는 내용이 늘 같다
 */
export async function submitVerdict(me: CurrentUser, requestId: string, input: { verdict: ReviewVerdict; summary: string | null; seen: string }): Promise<ReviewResult> {
  const target = await myRequest(me, requestId);
  if (!target) return NOT_REVIEWER;
  return change(me, target.applicationId, async (tx, app) => {
    const round = await currentRound(tx, app);
    const r = round.requests.find((x) => x.id === requestId) ?? refuse("다음 차수가 시작돼서 이 리뷰에는 답할 수 없어요");
    if (r.status !== "open" && !(r.status === "done" && r.verdict)) refuse("취소됐거나 거절한 리뷰예요");

    await lockDraft(tx, round.draftId);
    const sections = await tx.draftSection.findMany({ where: { draftId: round.draftId }, orderBy: { order: "asc" }, select: { id: true, content: true } });
    if (contentHash(sections) !== input.seen) refuse("그 사이 내용이 바뀌었어요. 창을 닫고 바뀐 내용을 확인한 뒤 다시 보내 주세요");
    if (input.verdict === "changes" && !input.summary) {
      const mine = await tx.reviewComment.count({ where: { authorId: me.id, parentId: null, resolvedAt: null, createdAt: { gte: round.createdAt }, section: { draftId: round.draftId } } });
      if (!mine) refuse("무엇을 고치면 되는지 총평이나 코멘트를 남겨 주세요");
    }
    await tx.workRequest.update({
      where: { id: r.id },
      data: { status: "done", verdict: input.verdict, reply: input.summary, respondedAt: new Date(), reviewedContent: sections.map((s) => ({ sectionId: s.id, content: s.content })) },
    });
    const event = await tx.workRequestEvent.create({ data: { requestId: r.id, userId: me.id, action: input.verdict, note: input.summary }, select: { id: true } });
    return () => runInBackground({ kind: "review-response", eventId: event.id });
  });
}

export async function declineReview(me: CurrentUser, requestId: string, reason: string | null): Promise<ReviewResult> {
  if (!reason) return { ok: false, message: "거절 사유를 한 줄 남겨 주세요" };
  const target = await myRequest(me, requestId);
  if (!target) return NOT_REVIEWER;
  return change(me, target.applicationId, async (tx) => {
    const r = await tx.workRequest.findUniqueOrThrow({ where: { id: requestId }, select: { status: true } });
    if (r.status !== "open") refuse("이미 끝난 리뷰예요");
    await tx.workRequest.update({ where: { id: requestId, status: "open" }, data: { status: "declined", reply: reason, respondedAt: new Date() } });
    const event = await tx.workRequestEvent.create({ data: { requestId, userId: me.id, action: "declined", note: reason }, select: { id: true } });
    return () => runInBackground({ kind: "review-response", eventId: event.id });
  });
}

/** 담당자 바꾸기. 리뷰 중에는 마지막 차수의 리뷰어를 담당자로 바꿀 수 없다 */
export function setOwner(me: CurrentUser, applicationId: string, ownerId: string): Promise<ReviewResult> {
  return change(me, applicationId, async (tx, app) => {
    await assertMembers(tx, app.companyId, [ownerId]);
    if (app.status === "review") {
      const round = await latestRound(tx, app.id);
      if (round?.requests.some((r) => r.toId === ownerId && r.status !== "canceled" && r.status !== "declined")) refuse("지금 차수의 리뷰어는 담당자가 될 수 없어요");
    }
    await tx.application.update({ where: { id: app.id }, data: { ownerId } });
  });
}

export type ReviewDialogData = {
  round: number;
  members: { id: string; name: string; noSlack: boolean; selected: boolean }[];
  due: string;
  today: string;
  deadline: string | null;
  counts: { empty: number; checks: number; openComments: number; openRequests: number; docsMissing: number; docsTotal: number };
};

/** 리뷰 요청 창에 보여 줄 것. 열 때마다 새로 읽는다 */
export async function reviewDialogData(me: CurrentUser, applicationId: string): Promise<ReviewDialogData | null> {
  const app = await prisma.application.findFirst({
    where: { id: applicationId, companyId: me.companyId },
    select: {
      id: true,
      ownerId: true,
      reviewerIds: true,
      announcement: { select: { applyEnd: true } },
      requiredDocs: { where: { status: { not: "na" } }, select: { status: true } },
      drafts: { orderBy: { version: "desc" }, take: 1, select: { sections: { select: { content: true, needsCheck: true } } } },
    },
  });
  if (!app) return null;
  const [last, users, comments, openRequests] = await Promise.all([
    latestRound(prisma, app.id),
    prisma.user.findMany({ where: { companyId: me.companyId, passwordHash: { not: null } }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, email: true, slackUserId: true } }),
    openComments([app.id]),
    prisma.workRequest.count({ where: { applicationId: app.id, roundId: null, status: "open" } }),
  ]);
  // 지난번에 수정을 요청한 사람 → 없으면 지난 리뷰어 → 예전에 지정해 둔 리뷰어
  const asked = last?.requests.filter((r) => hasVerdict(r, "changes")).map((r) => r.toId) ?? [];
  const picked = asked.length ? asked : app.reviewerIds;
  const now = new Date();
  const ownerId = app.ownerId ?? me.id;
  const { empty, checks } = draftCounts(app.drafts[0]?.sections ?? []);
  return {
    round: (last?.number ?? 0) + 1,
    members: users.filter((u) => u.id !== me.id && u.id !== ownerId).map((u) => ({ id: u.id, name: personName(u), noSlack: !u.slackUserId, selected: picked.includes(u.id) })),
    due: defaultReviewDue(app.announcement.applyEnd, now),
    today: kstDateString(now),
    deadline: app.announcement.applyEnd ? kstDateString(app.announcement.applyEnd) : null,
    counts: {
      empty,
      checks,
      openRequests,
      openComments: comments.get(app.id)?.current ?? 0,
      docsMissing: app.requiredDocs.filter((d) => d.status === "missing").length,
      docsTotal: app.requiredDocs.length,
    },
  };
}
