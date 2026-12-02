import "server-only";
import { prisma } from "@/server/db";
import { personName } from "@/server/reviewState";
import { draftText, isHandoffCancel, requestEventText, roundText, sortActivity, statusText, suggestionText, type ActivityItem } from "@/lib/activity";

const person = { select: { name: true, email: true } } as const;
const nameOrNull = (p: { name: string | null; email: string | null } | null) => (p ? personName(p) : null);

/** 지원 하나의 진행 기록 (최근 것부터 limit개). 내 회사 것만. 새로 저장하는 건 없고 이미 남은 기록을 모은다 */
export async function applicationActivity(applicationId: string, companyId: string, limit = 60): Promise<{ items: ActivityItem[]; more: boolean }> {
  const app = await prisma.application.findFirst({ where: { id: applicationId, companyId }, select: { id: true } });
  if (!app) return { items: [], more: false };
  const take = limit + 1;
  const [statuses, drafts, rounds, events, applied] = await Promise.all([
    prisma.applicationEvent.findMany({ where: { applicationId }, orderBy: { createdAt: "desc" }, take, select: { id: true, from: true, to: true, reason: true, createdAt: true, user: person } }),
    prisma.draft.findMany({ where: { applicationId }, orderBy: { version: "desc" }, take, select: { id: true, version: true, createdAt: true, createdBy: person } }),
    prisma.reviewRound.findMany({
      where: { applicationId },
      orderBy: { number: "desc" },
      take,
      select: { id: true, number: true, message: true, createdAt: true, requestedBy: person, requests: { orderBy: { createdAt: "asc" }, select: { to: person } } },
    }),
    prisma.workRequestEvent.findMany({
      where: { request: { applicationId, companyId } },
      orderBy: { createdAt: "desc" },
      take: take * 2,
      select: {
        id: true,
        action: true,
        note: true,
        createdAt: true,
        userId: true,
        user: person,
        request: { select: { kind: true, sectionTitle: true, to: person, round: { select: { number: true } } } },
      },
    }),
    prisma.reviewComment.findMany({
      where: { appliedAt: { not: null }, parentId: null, section: { draft: { applicationId } } },
      orderBy: { appliedAt: "desc" },
      take,
      select: { id: true, appliedAt: true, appliedBy: person, section: { select: { title: true } } },
    }),
  ]);

  const items: ActivityItem[] = [
    ...statuses.map((e) => ({ id: `s:${e.id}`, at: e.createdAt, who: nameOrNull(e.user), text: statusText(e.from, e.to), note: e.reason, tone: "status" as const })),
    ...drafts.map((d) => ({ id: `d:${d.id}`, at: d.createdAt, who: nameOrNull(d.createdBy), text: draftText(d.version), note: null, tone: "draft" as const })),
    ...rounds.map((r) => ({
      id: `r:${r.id}`,
      at: r.createdAt,
      who: nameOrNull(r.requestedBy),
      text: roundText(r.number, [...new Set(r.requests.map((q) => personName(q.to)))]),
      note: r.message,
      tone: "review" as const,
    })),
    ...events
      // 리뷰의 처음 보냄·다시 엶은 차수 줄과 겹친다. 남긴 말이 있는 것(넘기기)만. 넘긴 사람의 취소 줄도 넘기기 줄과 겹친다
      .filter((e) => !(e.request.round && (e.action === "sent" || e.action === "reopened") && !e.note) && !(e.request.round && isHandoffCancel(e.action, e.note)))
      .map((e) => ({
        id: `e:${e.id}`,
        at: e.createdAt,
        who: nameOrNull(e.user),
        text: requestEventText({ action: e.action, kind: e.request.kind, round: e.request.round?.number ?? null, to: personName(e.request.to), section: e.request.sectionTitle, auto: !e.userId, handoff: !!e.request.round && (e.action === "sent" || e.action === "reopened") }),
        note: e.note,
        tone: (e.request.round ? "review" : "request") as ActivityItem["tone"],
      })),
    ...applied.map((c) => ({ id: `c:${c.id}`, at: c.appliedAt!, who: nameOrNull(c.appliedBy), text: suggestionText(c.section.title), note: null, tone: "draft" as const })),
  ];
  const sorted = sortActivity(items);
  return { items: sorted.slice(0, limit), more: sorted.length > limit };
}
