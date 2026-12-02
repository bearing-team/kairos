import { prisma } from "@/server/db";
import { getCompany } from "@/server/company";
import { kstDayStart } from "@/lib/kst";
import { NOT_NEWS_WHERE } from "@/lib/announcementList";
import { FOCUS_STATUSES, TRACKED } from "@/lib/transitions";
import type { Prisma } from "@/generated/prisma/client";

const DAY = 86_400_000;
// 홈 화면 조회(히어로·리스트·오늘 할 일)는 src/server/home.ts

/** 접수 중이거나 시작 전, 또는 날짜 없음. 다른 소스의 중복은 빼고 대표 공고만 */
export function openAnnouncementWhere(now: Date): Prisma.AnnouncementWhereInput {
  return { duplicateOfId: null, recordOnly: false, OR: [{ applyEnd: null }, { applyEnd: { gte: kstDayStart(now) } }] };
}

/** 리스트 행·카드에 필요한 필드 */
export const rowSelect = {
  id: true,
  status: true,
  excludedReason: true,
  autoExcluded: true,
  createdAt: true,
  match: { select: { score: true, scoreStatus: true, eligibility: true, reasons: true, excludeReason: true } },
  announcement: {
    select: {
      id: true, source: true, title: true, organization: true, executingOrg: true, supportAmountText: true,
      regionLimit: true, applyStart: true, applyEnd: true, applyPeriodText: true, category: true, url: true, firstSeenAt: true,
      _count: { select: { duplicates: true } },
    },
  },
} satisfies Prisma.ApplicationSelect;
export type AppRow = Prisma.ApplicationGetPayload<{ select: typeof rowSelect }>;

/** "이번 주에 챙길 공고" (ARCHITECTURE.md 5.3): 7일 이내 마감 또는 점수 85+, 상태 new|drafting|review. 홈 헤드라인과 Slack 다이제스트가 같이 쓴다. 소식(뉴스·투자)은 지원할 공고가 아니라 뺀다 */
export function focusWhere(companyId: string, now: Date): Prisma.ApplicationWhereInput {
  const weekEnd = new Date(kstDayStart(now).getTime() + 8 * DAY); // D-7 마감까지
  return {
    companyId,
    announcement: { AND: [openAnnouncementWhere(now), NOT_NEWS_WHERE] },
    status: { in: FOCUS_STATUSES },
    OR: [{ announcement: { applyEnd: { lt: weekEnd } } }, { match: { score: { gte: 85 } } }],
  };
}

/** 사이드바 "관심 공고" 배지 = 마감 안 된 관심 공고 수 */
export async function interestedCount(now = new Date()) {
  const company = await getCompany();
  return prisma.application.count({ where: { companyId: company.id, status: "interested", announcement: openAnnouncementWhere(now) } });
}

/** 사이드바 "초안·리뷰" 배지 = 리뷰 대기 수 */
export async function reviewWaitingCount() {
  const company = await getCompany();
  return prisma.application.count({ where: { companyId: company.id, status: "review" } });
}

export async function getAnnouncementDetail(id: string) {
  const company = await getCompany();
  const a = await prisma.announcement.findUnique({
    where: { id },
    include: {
      attachments: { orderBy: { fileName: "asc" } },
      duplicateOf: { select: { id: true } },
      duplicates: { select: { id: true, source: true, url: true } },
      matches: { where: { companyId: company.id } },
      applications: {
        where: { companyId: company.id },
        include: { events: { orderBy: { createdAt: "desc" }, take: 10, include: { user: { select: { name: true, email: true } } } } },
      },
    },
  });
  if (!a) return null;
  const match = a.matches[0] ?? null;
  const card = match?.suggestedItemCardId ? await prisma.itemCard.findUnique({ where: { id: match.suggestedItemCardId }, select: { id: true, name: true } }) : null;
  return { a, match, application: a.applications[0] ?? null, suggestedCard: card };
}

/** 점수 대기 중인 수 (화면 안내용) */
export async function scoreBacklog(now = new Date()) {
  const company = await getCompany();
  return prisma.match.count({
    where: { companyId: company.id, hardFilterPassed: true, scoreStatus: { in: ["pending", "running"] }, announcement: openAnnouncementWhere(now), NOT: { application: { is: { status: { in: TRACKED } } } } },
  });
}
