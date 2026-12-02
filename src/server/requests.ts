import "server-only";
import { cache } from "react";
import { prisma } from "@/server/db";
import { runInBackground } from "@/server/jobs/background";
import type { CurrentUser } from "@/server/session";
import { byDue, dueChangeNote, parseDue, requestActionError, type HelpKind, type RequestAction } from "@/lib/requests";
import { openComments, reviewStates, reviewTurn } from "@/server/reviewState";
import type { Prisma } from "@/generated/prisma/client";

/** confirm이면 사람에게 한 번 물어보고 confirmed로 다시 부른다 */
export type RequestResult = { ok: true; id?: string } | { ok: false; message: string; confirm?: boolean };

/** 같은 회사 구성원 (비밀번호가 있는 = 가입한 사람만) */
export function companyMembers(companyId: string) {
  return prisma.user.findMany({
    where: { companyId, passwordHash: { not: null } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      slackUserId: true,
      createdAt: true,
    },
  });
}

/** 도움 요청 보내기. 받는 사람·지원·섹션이 모두 내 회사 것인지 서버에서 확인한다 */
export async function createRequest(
  me: CurrentUser,
  input: {
    applicationId: string;
    toId: string;
    kind: HelpKind;
    sectionId: string | null;
    message: string;
    due: string | null;
  },
): Promise<RequestResult> {
  if (input.toId === me.id) return { ok: false, message: "나에게는 요청할 수 없어요" };
  const [app, to] = await Promise.all([
    prisma.application.findFirst({
      where: { id: input.applicationId, companyId: me.companyId },
      select: { id: true, drafts: { orderBy: { version: "desc" }, take: 1, select: { id: true } } },
    }),
    prisma.user.findFirst({ where: { id: input.toId, companyId: me.companyId, passwordHash: { not: null } }, select: { id: true } }),
  ]);
  if (!app) return { ok: false, message: "공고를 찾지 못했어요" };
  if (!to) return { ok: false, message: "같은 회사 구성원에게만 요청할 수 있어요" };

  let sectionTitle: string | null = null;
  if (input.sectionId) {
    const sec = await prisma.draftSection.findFirst({ where: { id: input.sectionId, draft: { applicationId: app.id } }, select: { title: true, draftId: true } });
    if (!sec) return { ok: false, message: "섹션을 찾지 못했어요" };
    // 창을 열어 둔 사이 새 초안이 생겼으면, 이전 초안을 고치지 않게
    if (sec.draftId !== app.drafts[0]?.id) return { ok: false, message: "새 초안이 생겼어요. 새로고침한 뒤 다시 골라 주세요" };
    sectionTitle = sec.title;
  }
  const due = parseDue(input.due, new Date());
  if (!due.ok) return due;

  const created = await prisma.workRequest.create({
    data: {
      companyId: me.companyId,
      applicationId: app.id,
      sectionId: input.sectionId,
      sectionTitle,
      kind: input.kind,
      fromId: me.id,
      toId: to.id,
      message: input.message,
      dueAt: due.at,
      events: { create: { userId: me.id, action: "sent" } },
    },
    select: { id: true },
  });
  await runInBackground({ kind: "work-request", requestId: created.id });
  return { ok: true, id: created.id };
}

/** 차수가 있는 리뷰 요청인지 (예전 리뷰 요청은 아님) */
export async function isReviewRequest(me: CurrentUser, id: string) {
  return (await prisma.workRequest.count({ where: { id, companyId: me.companyId, roundId: { not: null } } })) > 0;
}

/**
 * 도움 요청(과 차수가 없는 예전 리뷰 요청) 완료·거절·취소·다시 열기.
 * 요청 행을 잠그고 상태와 기록을 같이 저장한 뒤 상대방에게 알린다.
 * confirmed가 아니면, 비어 있는 칸의 작성 요청을 완료할 때 한 번 묻는다 (confirm).
 * 다시 열 때 due(YYYY-MM-DD)를 주면 기한을 그날로 바꾸고 기록에 남긴다 (비우면 그대로)
 */
export async function updateRequest(me: CurrentUser, id: string, action: RequestAction, note: string | null, confirmed = false, due: string | null = null): Promise<RequestResult> {
  const newDue = action === "reopen" ? parseDue(due, new Date()) : ({ ok: true, at: null } as const);
  if (!newDue.ok) return newDue;
  const result = await prisma.$transaction(async (tx): Promise<RequestResult & { eventId?: string }> => {
    // 다른 회사 요청은 잠그지도 않는다
    await tx.$queryRaw`SELECT id FROM "WorkRequest" WHERE id = ${id} AND "companyId" = ${me.companyId} FOR UPDATE`;
    const r = await tx.workRequest.findFirst({
      where: { id, companyId: me.companyId },
      select: {
        fromId: true, toId: true, kind: true, status: true, roundId: true, reply: true, respondedAt: true, updatedAt: true,
        section: { select: { content: true, draft: { select: { id: true, application: { select: { drafts: { orderBy: { version: "desc" }, take: 1, select: { id: true } } } } } } } },
        events: { orderBy: { createdAt: "desc" }, take: 1, select: { action: true } },
      },
    });
    if (!r) return { ok: false, message: "요청을 찾지 못했어요" };
    if (r.roundId) return { ok: false, message: "리뷰는 초안 화면에서 답하거나 취소해 주세요" };
    const error = requestActionError(action, { status: r.status, isFrom: me.id === r.fromId, isTo: me.id === r.toId, note });
    if (error) return { ok: false, message: error };

    // 이전 버전의 칸은 묻지 않는다 (새 초안에서 썼을 수 있다)
    const current = r.section && r.section.draft.id === r.section.draft.application.drafts[0]?.id ? r.section : null;
    if (action === "done" && r.kind === "write" && current && !current.content.trim() && !confirmed) return { ok: false, confirm: true, message: "아직 비어 있어요. 완료할까요?" };

    if (action === "reopen") {
      // 기록을 남기기 전에 끝난 요청이면, 지우기 전에 그때의 답을 기록으로 옮긴다
      if (r.status !== "open" && r.events[0]?.action !== r.status) {
        await tx.workRequestEvent.create({
          data: { requestId: id, userId: r.status === "canceled" ? r.fromId : r.toId, action: r.status, note: r.reply, createdAt: r.respondedAt ?? r.updatedAt },
        });
      }
      await tx.workRequest.update({ where: { id }, data: { status: "open", reply: null, respondedAt: null, ...(newDue.at ? { dueAt: newDue.at } : {}) } });
    } else {
      await tx.workRequest.update({ where: { id }, data: { status: action, reply: note, respondedAt: new Date() } });
    }
    const eventNote = newDue.at ? [note, dueChangeNote(newDue.at)].filter(Boolean).join("\n") : note;
    const event = await tx.workRequestEvent.create({ data: { requestId: id, userId: me.id, action: action === "reopen" ? "reopened" : action, note: eventNote }, select: { id: true } });
    return { ok: true, eventId: event.id };
  });
  if (!result.ok) return result;
  if (result.eventId) await runInBackground({ kind: "request-update", eventId: result.eventId });
  return { ok: true };
}

const requestSelect = {
  id: true,
  kind: true,
  status: true,
  message: true,
  reply: true,
  dueAt: true,
  respondedAt: true,
  createdAt: true,
  applicationId: true,
  sectionTitle: true,
  round: { select: { number: true } },
  verdict: true,
  events: { orderBy: { createdAt: "asc" }, select: { id: true, action: true, note: true, createdAt: true, user: { select: { name: true, email: true } } } },
  section: { select: { order: true, draft: { select: { version: true } } } },
  from: { select: { id: true, name: true, email: true } },
  to: { select: { id: true, name: true, email: true } },
  application: {
    select: {
      status: true,
      announcement: {
        select: { id: true, title: true, applyStart: true, applyEnd: true },
      },
    },
  },
} satisfies Prisma.WorkRequestSelect;

export type RequestRow = Prisma.WorkRequestGetPayload<{
  select: typeof requestSelect;
}>;

// ── 내 차례 ─────────────────────────────
// 목록과 사이드바 배지가 같은 조건을 쓴다. 조건을 바꾸면 둘 다 같이 바뀐다

/** 나에게 온 진행 중인 리뷰·도움 요청 */
type Me = Pick<CurrentUser, "companyId" | "id">;
const receivedOpen = (me: Me): Prisma.WorkRequestWhereInput => ({ companyId: me.companyId, toId: me.id, status: "open" });

/** 내가 담당한 리뷰 중 초안에서 담당자 차례인 것 (리뷰를 기다리는 중만 아니면 모두) */
async function ownedTurns(me: Me) {
  const apps = await prisma.application.findMany({
    where: { companyId: me.companyId, ownerId: me.id, status: "review", announcement: { recordOnly: false } },
    select: { id: true, announcement: { select: { title: true, applyEnd: true } } },
  });
  const states = await reviewStates(apps.map((a) => a.id));
  return apps.flatMap((a) => {
    const state = states.get(a.id);
    return state && state.phase !== "waiting" ? [{ id: a.id, title: a.announcement.title, dueAt: a.announcement.applyEnd, state }] : [];
  });
}

/** 사이드바·하단 탭바 배지 = "내 차례" 수. 둘이 한 요청 안에서 같이 부르므로 한 번만 센다 */
const turnCount = cache(async (companyId: string, id: string) => {
  const me = { companyId, id };
  const [received, owned] = await Promise.all([prisma.workRequest.count({ where: receivedOpen(me) }), ownedTurns(me)]);
  return received + owned.length;
});
export const myTurnCount = (me: CurrentUser) => turnCount(me.companyId, me.id);

/** 내 차례: 리뷰할 초안 · 부탁받은 일 · 내가 담당한 초안. 배지와 수가 같아야 하므로 자르지 않는다 */
export async function myTurn(me: CurrentUser) {
  const [received, owned] = await Promise.all([prisma.workRequest.findMany({ where: receivedOpen(me), orderBy: { createdAt: "asc" }, select: requestSelect }), ownedTurns(me)]);
  const comments = await openComments(owned.map((o) => o.id));
  return {
    count: received.length + owned.length,
    reviews: received.filter((r) => r.round).sort(byDue),
    helps: received.filter((r) => !r.round).sort(byDue),
    owned: owned.sort(byDue).map((o) => ({ id: o.id, title: o.title, dueAt: o.dueAt, phase: o.state.phase, line: reviewTurn(o.state).line, comments: comments.get(o.id)?.current ?? 0 })),
  };
}

const roundSelect = {
  id: true,
  number: true,
  dueAt: true,
  createdAt: true,
  applicationId: true,
  application: { select: { announcement: { select: { title: true } } } },
  requests: { orderBy: { createdAt: "asc" }, select: { status: true, verdict: true, respondedAt: true, to: { select: { id: true, name: true, email: true } } } },
} satisfies Prisma.ReviewRoundSelect;
export type RoundRow = Prisma.ReviewRoundGetPayload<{ select: typeof roundSelect }>;

/** 내가 요청한 차수 (요청한 뒤 내가 리뷰어를 더한 차수도) */
const mySentRounds = (me: CurrentUser): Prisma.ReviewRoundWhereInput => ({
  application: { companyId: me.companyId, announcement: { recordOnly: false } },
  OR: [{ requestedById: me.id }, { requests: { some: { fromId: me.id } } }],
});
const mySentHelps = (me: CurrentUser): Prisma.WorkRequestWhereInput => ({ companyId: me.companyId, fromId: me.id, roundId: null });

/** 기다리는 일: 내가 보낸 진행 중인 도움 요청, 그리고 차수 하나로 묶은 리뷰 */
export async function waitingOn(me: CurrentUser) {
  const [rounds, helps] = await Promise.all([
    prisma.reviewRound.findMany({ where: { AND: [mySentRounds(me), { requests: { some: { status: "open" } } }] }, orderBy: { createdAt: "asc" }, select: roundSelect }),
    prisma.workRequest.findMany({ where: { ...mySentHelps(me), status: "open" }, orderBy: { createdAt: "asc" }, select: requestSelect }),
  ]);
  return { count: rounds.length + helps.length, rounds: rounds.sort(byDue), helps: helps.sort(byDue) };
}

/** 끝난 일: 받은 요청과 보낸 도움 요청, 내가 요청한 차수. 최근에 끝난 순서 */
export async function closedWork(me: CurrentUser, take = 100) {
  const [requests, rounds] = await Promise.all([
    prisma.workRequest.findMany({
      where: { companyId: me.companyId, status: { not: "open" }, OR: [{ toId: me.id }, mySentHelps(me)] },
      orderBy: [{ respondedAt: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }],
      take,
      select: requestSelect,
    }),
    prisma.reviewRound.findMany({ where: { AND: [mySentRounds(me), { requests: { none: { status: "open" } } }] }, orderBy: { createdAt: "desc" }, take, select: roundSelect }),
  ]);
  return [
    ...requests.map((request) => ({ kind: "request" as const, at: (request.respondedAt ?? request.createdAt).getTime(), request })),
    ...rounds.map((round) => ({ kind: "round" as const, at: Math.max(round.createdAt.getTime(), ...round.requests.map((r) => r.respondedAt?.getTime() ?? 0)), round })),
  ]
    .sort((a, b) => b.at - a.at)
    .slice(0, take);
}

/** 초안 화면: 이 지원에 걸린 도움 요청 (진행 중 먼저, 최근 끝난 것 몇 개). 차수가 있는 리뷰는 리뷰 패널에서 본다 */
export async function applicationRequests(me: CurrentUser, applicationId: string) {
  const [open, closed] = await Promise.all([
    prisma.workRequest.findMany({
      where: { companyId: me.companyId, applicationId, status: "open", roundId: null },
      orderBy: { createdAt: "desc" },
      select: requestSelect,
    }),
    prisma.workRequest.findMany({
      where: {
        companyId: me.companyId,
        applicationId,
        roundId: null,
        status: { not: "open" },
      },
      orderBy: { updatedAt: "desc" },
      take: 5,
      select: requestSelect,
    }),
  ]);
  return { open, closed };
}
