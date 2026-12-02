import "server-only";
import { prisma } from "@/server/db";
import { companyMembers } from "@/server/requests";
import { openAnnouncementWhere } from "@/server/matches";
import { checkItems, groupInterested, stringList } from "@/lib/interested";
import { LIST_STATUS } from "@/server/announcements";
import type { CurrentUser } from "@/server/session";

/** 관심 공고가 이보다 많으면 오래된 것부터 잘린다 (화면 아래에 알린다) */
const LIMIT = 200;

const select = {
  id: true,
  ownerId: true,
  statusChangedAt: true,
  match: { select: { score: true, scoreStatus: true, eligibility: true, reasons: true, risks: true, filterNotes: true } },
  announcement: {
    select: {
      id: true,
      title: true,
      organization: true,
      executingOrg: true,
      supportAmountText: true,
      regionLimit: true,
      applyStart: true,
      applyEnd: true,
      attachments: { select: { kind: true } },
    },
  },
  // 누가 언제 관심으로 골랐는지 (마지막 한 번)
  events: { where: { to: "interested" as const }, orderBy: { createdAt: "desc" as const }, take: 1, select: { createdAt: true, user: { select: { name: true, email: true } } } },
};

/** 관심 공고 화면: 내 회사의 관심(interested) 공고를 마감 단계로 묶는다. 다른 소스의 중복·밖에서 낸 기록은 뺀다 */
export async function listInterested(me: CurrentUser, now = new Date()) {
  const where = { companyId: me.companyId, status: "interested" as const, announcement: { duplicateOfId: null, recordOnly: false } };
  const [rows, total, members, unsorted] = await Promise.all([
    prisma.application.findMany({ where, orderBy: { statusChangedAt: "desc" }, take: LIMIT, select }),
    prisma.application.count({ where }),
    companyMembers(me.companyId),
    // 분류 전(new·triage) 첫 공고: 공고 목록 "분류 시작"과 같은 순서
    prisma.application.findMany({
      where: { companyId: me.companyId, status: { in: LIST_STATUS.unsorted }, announcement: openAnnouncementWhere(now) },
      orderBy: [{ match: { score: { sort: "desc", nulls: "last" } } }, { announcement: { applyEnd: { sort: "asc", nulls: "last" } } }, { id: "asc" }],
      select: { announcementId: true },
    }),
  ]);
  const items = rows.map((r) => ({
    id: r.id,
    ownerId: r.ownerId,
    announcementId: r.announcement.id,
    title: r.announcement.title,
    meta: [
      r.announcement.organization,
      r.announcement.executingOrg !== r.announcement.organization ? r.announcement.executingOrg : null,
      r.announcement.supportAmountText,
      r.announcement.regionLimit ? `${r.announcement.regionLimit} 한정` : null,
    ].filter((x): x is string => !!x),
    applyStart: r.announcement.applyStart,
    applyEnd: r.announcement.applyEnd,
    score: r.match.score,
    scoreStatus: r.match.scoreStatus,
    eligibility: r.match.eligibility,
    reasons: stringList(r.match.reasons),
    checks: checkItems(r.match.risks, r.match.filterNotes),
    attachments: r.announcement.attachments.map((a) => a.kind),
    pickedBy: r.events[0] ? { at: r.events[0].createdAt, name: r.events[0].user?.name ?? r.events[0].user?.email ?? null } : { at: r.statusChangedAt, name: null },
  }));
  return {
    groups: groupInterested(items, now),
    truncated: total > rows.length,
    members: members.map(({ id, name, email }) => ({ id, name, email })),
    unsorted: { count: unsorted.length, first: unsorted[0]?.announcementId ?? null },
  };
}
export type InterestedData = Awaited<ReturnType<typeof listInterested>>;
export type InterestedItem = InterestedData["groups"]["open"][number];
