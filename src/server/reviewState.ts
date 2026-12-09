// 리뷰의 지금 상태 읽기 (바꾸는 건 reviews.ts). 워커의 Slack 알림에서도 쓰므로 server-only 없음
import { createHash } from "node:crypto";
import { prisma } from "@/server/db";
import { changedSince, changedSinceAny, draftCounts, hasVerdict, isPending, parseSeen, phaseLine, reviewPhase, type Change, type ReviewPhase, type SectionLike, type SubmitFacts } from "@/lib/review";
import type { ApplicationStatus } from "@/lib/status";
import type { Prisma } from "@/generated/prisma/client";

/** 트랜잭션 안에서도 읽을 수 있게 */
export type Db = Prisma.TransactionClient;

/** 같은 지원의 리뷰·상태·새 초안을 한 줄로 세운다. 초안까지 잠글 때는 늘 지원 → 초안 순서로 */
export async function lockApplication(tx: Db, applicationId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Application" WHERE id = ${applicationId} FOR UPDATE`;
}
/** 본문 저장과 리뷰 결과 저장이 겹치지 않게 (보지 않은 내용이 승인되는 것을 막는다) */
export async function lockDraft(tx: Db, draftId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Draft" WHERE id = ${draftId} FOR UPDATE`;
}

/** 화면에서 본 내용과 지금 내용이 같은지 비교하는 값 */
export function contentHash(sections: { id: string; content: string }[]): string {
  const rows = sections.map((s) => [s.id, s.content]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return createHash("sha256").update(JSON.stringify(rows)).digest("hex");
}

const person = { select: { id: true, name: true, email: true } } as const;
export type Person = { id: string; name: string | null; email: string | null };
export const personName = (p: { name: string | null; email: string | null } | null | undefined) => p?.name ?? p?.email ?? "구성원";

/** 마지막 차수 (리뷰어는 요청한 순서대로) */
export function latestRound(db: Db, applicationId: string) {
  return db.reviewRound.findFirst({
    where: { applicationId },
    orderBy: { number: "desc" },
    include: { requestedBy: person, requests: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { to: person } } },
  });
}
export type Round = NonNullable<Awaited<ReturnType<typeof latestRound>>>;

/** 모든 차수, 1차부터 (초안 화면의 단계 표시·리뷰 기록). 호출 전에 회사 확인을 끝낸 지원만 넘긴다 */
export function allRounds(db: Db, applicationId: string): Promise<Round[]> {
  return db.reviewRound.findMany({
    where: { applicationId },
    orderBy: { number: "asc" },
    include: { requestedBy: person, requests: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { to: person } } },
  });
}

export type ReviewState = { phase: ReviewPhase; number: number | null; pending: Person[]; changes: Person[]; approved: Person[]; owner: Person | null };

/** 보드·홈·공고 상세용. 지원마다 마지막 차수와 최신 초안만 본다 */
export async function reviewStates(applicationIds: string[]): Promise<Map<string, ReviewState>> {
  if (!applicationIds.length) return new Map();
  const apps = await prisma.application.findMany({
    where: { id: { in: applicationIds } },
    select: {
      id: true,
      ownerId: true,
      drafts: { orderBy: { version: "desc" }, take: 1, select: { id: true } },
      reviewRounds: { orderBy: { number: "desc" }, take: 1, select: { number: true, draftId: true, requests: { orderBy: { createdAt: "asc" }, select: { status: true, verdict: true, to: person } } } },
    },
  });
  const ownerIds = [...new Set(apps.flatMap((a) => a.ownerId ?? []))];
  const owners = new Map((ownerIds.length ? await prisma.user.findMany({ where: { id: { in: ownerIds } }, ...person }) : []).map((u) => [u.id, u]));
  return new Map(
    apps.map((a) => {
      const round = a.reviewRounds[0] ?? null;
      const rs = round?.requests ?? [];
      return [
        a.id,
        {
          phase: reviewPhase(round, a.drafts[0]?.id ?? null),
          number: round?.number ?? null,
          pending: rs.filter(isPending).map((r) => r.to),
          changes: rs.filter((r) => hasVerdict(r, "changes")).map((r) => r.to),
          approved: rs.filter((r) => hasVerdict(r, "approved")).map((r) => r.to),
          owner: (a.ownerId && owners.get(a.ownerId)) || null,
        },
      ];
    }),
  );
}

/** 카드에 보여 줄 한 줄과 지금 차례인 사람 (리뷰 중일 때) */
export function reviewTurn(s: ReviewState): { line: string; people: Person[] } {
  return {
    line: phaseLine(s.phase, { pending: s.pending.map(personName), changes: s.changes.length, owner: s.owner ? personName(s.owner) : null }),
    people: s.phase === "waiting" ? s.pending : s.owner ? [s.owner] : [],
  };
}

export type OpenComments = { current: number; previous: { version: number; count: number }[] };

/** 열린 코멘트(답글은 세지 않는다): 최신 버전과 이전 버전을 나눠 센다 (보드와 초안 화면이 같이 쓴다) */
export async function openComments(applicationIds: string[], db: Db = prisma): Promise<Map<string, OpenComments>> {
  if (!applicationIds.length) return new Map();
  const drafts = await db.draft.findMany({
    where: { applicationId: { in: applicationIds } },
    orderBy: { version: "desc" },
    select: { applicationId: true, version: true, sections: { select: { _count: { select: { comments: { where: { parentId: null, resolvedAt: null } } } } } } },
  });
  const out = new Map<string, OpenComments>();
  for (const d of drafts) {
    const count = d.sections.reduce((n, s) => n + s._count.comments, 0);
    const cur = out.get(d.applicationId);
    if (!cur) out.set(d.applicationId, { current: count, previous: [] });
    else if (count) cur.previous.push({ version: d.version, count });
  }
  return out;
}

/** 승인한 뒤 바뀐 곳 (승인한 사람이 여럿이면 합친다) */
export function changedAfterApproval(round: Pick<Round, "requests">, sections: SectionLike[]): Change[] {
  const approved = round.requests.filter((r) => hasVerdict(r, "approved")).sort((a, b) => (a.respondedAt?.getTime() ?? 0) - (b.respondedAt?.getTime() ?? 0));
  return changedSinceAny(
    approved.flatMap((r) => {
      const seen = parseSeen(r.reviewedContent);
      return seen ? [seen] : [];
    }),
    sections,
  );
}

/** 이 사람이 이 지원에서 마지막으로 보낸 리뷰 결과와 그때 본 내용 */
export function lastReview(applicationId: string, companyId: string, userId: string) {
  return prisma.workRequest.findFirst({
    where: { applicationId, companyId, toId: userId, status: "done", verdict: { not: null }, roundId: { not: null } },
    orderBy: { round: { number: "desc" } },
    select: { reviewedContent: true, round: { select: { number: true, draftId: true } } },
  });
}

/** 지난번에 본 뒤 바뀐 곳. 이 초안을 본 적이 없으면 null (새 초안은 칸이 모두 달라서 전체를 봐야 한다) */
export function changedSinceReview(last: Awaited<ReturnType<typeof lastReview>>, draftId: string, sections: SectionLike[]): { round: number; changes: Change[] } | null {
  if (last?.round?.draftId !== draftId) return null;
  const seen = parseSeen(last.reviewedContent);
  return seen && { round: last.round.number, changes: changedSince(seen, sections) };
}

/** 제출 전 확인: 화면에 보여 주고, 제출할 때 기록에도 남긴다 */
export async function submitFacts(db: Db, applicationId: string, status: ApplicationStatus): Promise<SubmitFacts & { changed: (Change & { after: string })[] }> {
  const [draft, round, docsMissing, comments] = await Promise.all([
    db.draft.findFirst({ where: { applicationId }, orderBy: { version: "desc" }, select: { id: true, sections: { orderBy: { order: "asc" }, select: { id: true, title: true, content: true, needsCheck: true } } } }),
    latestRound(db, applicationId),
    db.requiredDoc.count({ where: { applicationId, status: "missing" } }),
    openComments([applicationId], db),
  ]);
  const sections = draft?.sections ?? [];
  const phase = reviewPhase(round, draft?.id ?? null);
  const counts = draftCounts(sections);
  const changed = round && phase !== "outdated" ? changedAfterApproval(round, sections) : [];
  return {
    status,
    phase,
    round: round?.number ?? null,
    approved: round?.requests.filter((r) => hasVerdict(r, "approved")).length ?? 0,
    changes: round?.requests.filter((r) => hasVerdict(r, "changes")).length ?? 0,
    pending: round?.requests.filter(isPending).length ?? 0,
    changedAfter: changed.length,
    changed: changed.map((c) => ({ ...c, after: sections.find((s) => s.id === c.id)!.content })),
    openComments: comments.get(applicationId)?.current ?? 0,
    empty: counts.empty,
    checks: counts.checks,
    docsMissing,
  };
}

/** 답하지 않은 리뷰 요청을 취소하고 취소한 요청 id를 돌려준다 (알림은 부른 쪽에서). 먼저 lockApplication()을 한다 */
export async function cancelOpenReviews(tx: Db, applicationId: string, userId: string | null, note: string): Promise<string[]> {
  const open = await tx.workRequest.findMany({ where: { applicationId, roundId: { not: null }, status: "open" }, select: { id: true } });
  const ids = open.map((r) => r.id);
  if (!ids.length) return [];
  await tx.workRequest.updateMany({ where: { id: { in: ids } }, data: { status: "canceled", respondedAt: new Date() } });
  await tx.workRequestEvent.createMany({ data: ids.map((requestId) => ({ requestId, userId, action: "canceled" as const, note })) });
  return ids;
}
