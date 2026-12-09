// 홈(`/home`) 화면 전용 조회. 기획은 docs/plans/home.md
// - getHomeData(): 헤드라인·히어로·보조 카드·추천 공고 리스트 (B안)
// - getToday(): "오늘 할 일" 카드들. 히어로를 막지 않게 따로 스트리밍하고, 카드 하나가 실패해도 나머지는 보인다
import "server-only";
import { prisma } from "@/server/db";
import { focusWhere, openAnnouncementWhere, rowSelect } from "@/server/matches";
import { reviewStates, reviewTurn } from "@/server/reviewState";
import { draftProgress } from "@/server/drafts";
import { myTurn } from "@/server/requests";
import { unsortedQueue } from "@/server/announcements";
import type { CurrentUser } from "@/server/session";
import { kstDayStart } from "@/lib/kst";
import { NOT_NEWS_WHERE } from "@/lib/announcementList";
import { eventDdayLabel, timeline } from "@/lib/dday";
import { eventDateLabel, nextDeadline, type Deadline } from "@/lib/events";
import { isDueSoon, needsAttention, scheduleItems, scheduleText, type ScheduleItem } from "@/lib/tracking";
import { REQUEST_KIND, requestHref } from "@/lib/requests";
import { EVENT_STATUS_STYLE, STATUS_STYLE } from "@/lib/status";
import { HERO_STATUSES, IN_PROGRESS, UNSORTED } from "@/lib/transitions";
import type { ApplicationStatus, Prisma } from "@/generated/prisma/client";

const DAY = 86_400_000;

/** 홈에 올리는 공고: 마감 안 된 대표 공고 중 소식(뉴스레터의 뉴스·투자)은 뺀다. 공고 목록 기본 화면(`baseWhere`)과 같은 기준 */
const homeOpen = (now: Date): Prisma.AnnouncementWhereInput => ({ AND: [openAnnouncementWhere(now), NOT_NEWS_WHERE] });

// ── 추천 공고 탭 ─────────────────────────────

/** "이번 주"는 헤드라인과 같은 focusWhere(). 나머지는 공고 목록(`/announcements?status=`)과 같은 상태라 개수가 이어진다 */
export const HOME_TABS = ["focus", "all", "new", "progress", "excluded"] as const;
export type HomeTab = (typeof HOME_TABS)[number];
type StatusTab = Exclude<HomeTab, "focus">;
const TAB_STATUSES: Record<StatusTab, ApplicationStatus[]> = {
  all: ["new", ...IN_PROGRESS],
  new: UNSORTED,
  progress: ["drafting", "review", "applying"],
  excluded: ["excluded"],
};
/** "전체 공고 보기"가 가는 곳 */
export const TAB_MORE_HREF: Record<HomeTab, string> = {
  focus: "/announcements?sort=deadline",
  all: "/announcements",
  new: "/announcements?status=unsorted",
  progress: "/announcements?status=progress",
  excluded: "/announcements?status=excluded",
};
const HOME_LIST_LIMIT = 20;

const byScore: Prisma.ApplicationOrderByWithRelationInput[] = [
  { match: { score: { sort: "desc", nulls: "last" } } },
  { announcement: { applyEnd: { sort: "asc", nulls: "last" } } },
];
const byDeadline: Prisma.ApplicationOrderByWithRelationInput[] = [
  { announcement: { applyEnd: { sort: "asc", nulls: "last" } } },
  { match: { score: { sort: "desc", nulls: "last" } } },
];

export async function getHomeData(me: CurrentUser, tab: HomeTab, now = new Date()) {
  const open = homeOpen(now);
  const base = { companyId: me.companyId, announcement: open } satisfies Prisma.ApplicationWhereInput;
  const focus = focusWhere(me.companyId, now);

  // DB까지 오가는 시간이 길어 한꺼번에 보낸다. 급한 공고·새 공고는 대표와 겹칠 수 있어 2개씩 읽고 대표를 뺀다
  const [todayNew, focusCount, hero, counts, urgentTop, freshTop, main, excluded] = await Promise.all([
    prisma.announcement.count({ where: { AND: [{ duplicateOfId: null, recordOnly: false, firstSeenAt: { gte: kstDayStart(now) } }, NOT_NEWS_WHERE] } }),
    prisma.application.count({ where: focus }),
    prisma.application.findFirst({
      where: { ...base, status: { in: HERO_STATUSES }, match: { score: { not: null } } },
      orderBy: byScore,
      select: rowSelect,
    }),
    prisma.application.groupBy({ by: ["status"], where: base, _count: { _all: true } }),
    prisma.application.findMany({
      where: { ...base, status: { in: ["drafting", "review", "applying"] }, announcement: { AND: [open, { applyEnd: { not: null } }] } },
      orderBy: { announcement: { applyEnd: "asc" } },
      take: 2,
      select: rowSelect,
    }),
    prisma.application.findMany({
      where: { ...base, status: "new", createdAt: { gte: new Date(now.getTime() - DAY) }, match: { score: { not: null } } },
      orderBy: byScore,
      take: 2,
      select: rowSelect,
    }),
    tab === "focus"
      ? prisma.application.findMany({ where: focus, orderBy: byDeadline, take: HOME_LIST_LIMIT, select: rowSelect })
      : prisma.application.findMany({ where: { ...base, status: { in: TAB_STATUSES[tab] } }, orderBy: byScore, take: HOME_LIST_LIMIT, select: rowSelect }),
    tab === "all" ? prisma.application.findMany({ where: { ...base, status: "excluded" }, orderBy: byScore, take: 5, select: rowSelect }) : [],
  ]);
  const urgent = urgentTop.find((r) => r.id !== hero?.id) ?? null;
  const fresh = freshTop.find((r) => r.id !== hero?.id) ?? null;

  // 리스트: "전체"는 진행 가능한 것 먼저, 남는 자리에 제외된 것 (B안처럼 흐리게 맨 아래)
  const list = [...main, ...excluded.slice(0, Math.max(0, HOME_LIST_LIMIT - main.length))];

  const n = (ss: ApplicationStatus[]) => counts.filter((c) => ss.includes(c.status)).reduce((s, c) => s + c._count._all, 0);
  const tabCounts: Record<HomeTab, number> = {
    focus: focusCount,
    all: n([...TAB_STATUSES.all, "excluded"]),
    new: n(TAB_STATUSES.new),
    progress: n(TAB_STATUSES.progress),
    excluded: n(TAB_STATUSES.excluded),
  };

  // 히어로·마감 임박 카드의 초안 진행률과 리뷰 차례는 서로 기다리지 않는다
  const progressIds = [hero, urgent].filter((r) => r && (r.status === "drafting" || r.status === "review")).map((r) => r!.id);
  const [progress, state] = await Promise.all([
    draftProgress(progressIds),
    urgent?.status === "review" ? reviewStates([urgent.id]).then((m) => m.get(urgent.id)) : undefined,
  ]);
  const pick = (id?: string) => {
    const p = id ? progress.get(id) : undefined;
    return p ? { done: p.done, total: p.total } : null;
  };

  return {
    todayNew,
    focusCount,
    hero,
    heroProgress: pick(hero?.id),
    urgent,
    urgentProgress: pick(urgent?.id),
    urgentTurn: state ? reviewTurn(state) : null,
    fresh,
    list,
    tabCounts,
    listLimit: HOME_LIST_LIMIT,
  };
}

/** 기본 소스(기업마당·K-Startup) 중 마지막 가져오기가 실패한 것 + 오류가 남은 켜 둔 게시판 수 */
export async function sourceProblems() {
  const [runs, boards] = await Promise.all([
    prisma.syncRun.findMany({ where: { source: { in: ["bizinfo", "kstartup"] }, finishedAt: { not: null } }, orderBy: { startedAt: "desc" }, take: 20, select: { source: true, error: true } }),
    prisma.boardSource.count({ where: { enabled: true, lastError: { not: null } } }),
  ]);
  const failing = (["bizinfo", "kstartup"] as const).filter((s) => runs.find((r) => r.source === s)?.error);
  return { failing, boards };
}

// ── 오늘 할 일 ─────────────────────────────

/** 카드 한 줄. 화면은 이 모양만 그린다 */
export type TodayItem = {
  key: string;
  title: string;
  meta: string | null;
  href: string;
  /** 오른쪽 작은 글자 (D-day, 기한) */
  due: string | null;
  urgent: boolean;
};
/** 카드 하나. 조회가 실패하면 null (화면에서 "불러오지 못했어요") */
export type TodayCard<T = object> = { count: number; items: TodayItem[] } & T;

const ITEMS = 3;
/** 지원 일정·행사를 홈에 올리는 기간 */
export const TODAY_WINDOW_DAYS = 14;

const dayDiff = (d: Date, now: Date) => Math.round((kstDayStart(d).getTime() - kstDayStart(now).getTime()) / DAY);
/** 요청 기한 → "오늘까지", "내일까지", "D-3", "2일 지남" */
export function dueText(dueAt: Date | null, now: Date): { text: string | null; urgent: boolean } {
  if (!dueAt) return { text: null, urgent: false };
  const d = dayDiff(dueAt, now);
  if (d < 0) return { text: `${-d}일 지남`, urgent: true };
  if (d === 0) return { text: "오늘까지", urgent: true };
  if (d === 1) return { text: "내일까지", urgent: true };
  return { text: `D-${d}`, urgent: d <= 3 };
}

async function requestsCard(me: CurrentUser, now: Date): Promise<TodayCard> {
  const t = await myTurn(me);
  // 리뷰할 초안 · 부탁받은 일 · 내가 담당한 초안을 기한순으로 섞는다 (요청 화면의 "내 차례"와 같은 수)
  const rows: (TodayItem & { at: number })[] = [
    ...t.reviews.map((r) => ({
      key: `r:${r.id}`,
      title: r.application.announcement.title,
      meta: `${r.round ? `${r.round.number}차 ` : ""}리뷰 요청 · ${r.from.name ?? r.from.email ?? "누군가"}`,
      href: requestHref(r.applicationId, r.section),
      at: r.dueAt?.getTime() ?? Infinity,
      ...pickDue(r.dueAt, now),
    })),
    ...t.helps.map((r) => ({
      key: `h:${r.id}`,
      title: r.sectionTitle ? `${r.sectionTitle} · ${r.application.announcement.title}` : r.application.announcement.title,
      meta: `${REQUEST_KIND[r.kind].label} · ${r.from.name ?? r.from.email ?? "누군가"}`,
      href: requestHref(r.applicationId, r.section),
      at: r.dueAt?.getTime() ?? Infinity,
      ...pickDue(r.dueAt, now),
    })),
    ...t.owned.map((o) => ({
      key: `o:${o.id}`,
      title: o.title,
      meta: o.line,
      href: `/applications/${o.id}/draft`,
      at: o.dueAt?.getTime() ?? Infinity,
      ...pickDue(o.dueAt, now, true),
    })),
  ];
  rows.sort((a, b) => a.at - b.at);
  return { count: t.count, items: rows.slice(0, ITEMS).map(({ at: _at, ...r }) => r) };
}
/** 담당 초안은 요청 기한이 아니라 공고 마감이라 D-day로 */
function pickDue(dueAt: Date | null, now: Date, deadline = false) {
  if (!deadline) {
    const d = dueText(dueAt, now);
    return { due: d.text, urgent: d.urgent };
  }
  const t = timeline(null, dueAt, now);
  return t.phase === "open" && t.daysLeft !== null ? { due: t.daysLeft === 0 ? "오늘 마감" : `D-${t.daysLeft}`, urgent: t.urgent } : { due: null, urgent: false };
}

/**
 * 초안 작성 중·리뷰 중, 마감 빠른 순. 수는 전부(보드와 같음), 줄에서는 위 "마감 임박" 카드에 나온 것을 뺀다.
 * 마감 임박 id는 getHomeData()가 정하므로 약속으로 받아 조회를 먼저 보내 둔다
 */
async function draftsCard(me: CurrentUser, now: Date, skip: Promise<string | null>): Promise<TodayCard> {
  const where: Prisma.ApplicationWhereInput = { companyId: me.companyId, status: { in: ["drafting", "review"] }, announcement: homeOpen(now) };
  const [count, all, skipId] = await Promise.all([
    prisma.application.count({ where }),
    prisma.application.findMany({
      where,
      orderBy: byDeadline,
      take: ITEMS + 1,
      select: { id: true, status: true, announcement: { select: { title: true, applyStart: true, applyEnd: true } } },
    }),
    skip,
  ]);
  const rows = all.filter((r) => r.id !== skipId).slice(0, ITEMS);
  const progress = await draftProgress(rows.map((r) => r.id));
  return {
    count,
    items: rows.map((r) => {
      const t = timeline(r.announcement.applyStart, r.announcement.applyEnd, now);
      const p = progress.get(r.id);
      const state = r.status === "drafting" && (p?.status === "preparing" || p?.status === "running") ? "초안 만드는 중" : STATUS_STYLE[r.status].label;
      return {
        key: r.id,
        title: r.announcement.title,
        meta: [state, p && p.total ? `${p.done}/${p.total} 채움` : null].filter(Boolean).join(" · "),
        href: `/applications/${r.id}/draft`,
        due: t.phase === "open" && t.daysLeft !== null ? (t.daysLeft === 0 ? "오늘 마감" : `D-${t.daysLeft}`) : null,
        urgent: t.phase === "open" && t.urgent,
      };
    }),
  };
}

const stepOrder = [{ order: "asc" }, { createdAt: "asc" }] satisfies Prisma.ApplicationStepOrderByWithRelationInput[];

/** 지원 현황: 정리할 것(결과 확인·완료 확인) + 14일 안 일정. 지원마다 가장 급한 일정 하나 */
async function trackingCard(me: CurrentUser, now: Date): Promise<TodayCard> {
  const apps = await prisma.application.findMany({
    where: { companyId: me.companyId, status: { in: ["submitted", "result_pass"] } },
    select: { id: true, status: true, finalResultDate: true, finalResultText: true, steps: { orderBy: stepOrder }, announcement: { select: { title: true } } },
  });
  const soon = (i: ScheduleItem) => isDueSoon(i) && (needsAttention(i) || (i.daysLeft !== null && i.daysLeft <= TODAY_WINDOW_DAYS));
  const rows = apps.flatMap((a) => {
    const first = scheduleItems(a, now).find(soon);
    return first ? [{ app: a, item: first }] : [];
  });
  const rank = (i: ScheduleItem) => (i.type === "result" ? 0 : i.type === "confirm" ? 1 : 2);
  rows.sort((x, y) => rank(x.item) - rank(y.item) || (x.item.date?.getTime() ?? Infinity) - (y.item.date?.getTime() ?? Infinity));
  return {
    count: rows.length,
    items: rows.slice(0, ITEMS).map(({ app, item }) => ({
      key: `${app.id}:${item.key}`,
      title: app.announcement.title,
      meta: item.type === "date" ? [item.label, item.time, item.place].filter(Boolean).join(" · ") : scheduleText(item),
      href: `/history/${app.id}`,
      due: item.type === "date" && item.daysLeft !== null ? (item.daysLeft === 0 ? "오늘" : `D-${item.daysLeft}`) : null,
      urgent: needsAttention(item) || item.urgent,
    })),
  };
}

/**
 * 행사: 갈 행사(going·registered) 중 14일 안에 열리는 것 + 신청 마감 7일 이내(신청 완료 제외).
 * pending = 검토 전 행사 수 (링크용)
 */
async function eventsCard(me: CurrentUser, now: Date): Promise<TodayCard<{ pending: number }>> {
  const today = kstDayStart(now);
  const until = new Date(today.getTime() + (TODAY_WINDOW_DAYS + 1) * DAY);
  const upcoming: Prisma.EventWhereInput = { OR: [{ startDate: null }, { endDate: { gte: today } }, { endDate: null, startDate: { gte: today } }] };
  const [pending, rows] = await Promise.all([
    prisma.event.count({ where: { companyId: me.companyId, status: "pending", ...upcoming } }),
    prisma.event.findMany({
      where: {
        companyId: me.companyId,
        AND: [
          upcoming,
          {
            OR: [
              { status: { in: ["going", "registered"] }, startDate: { lt: until } },
              { status: { in: ["pending", "going"] }, options: { some: { applyEnd: { gte: today, lt: new Date(today.getTime() + 8 * DAY) } } } },
            ],
          },
        ],
      },
      orderBy: [{ startDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
      take: 30,
      select: { id: true, title: true, status: true, startDate: true, endDate: true, venue: true, options: { select: { applyEnd: true, selected: true } } },
    }),
  ]);
  const items = rows.flatMap((e) => {
    const deadline: Deadline = e.status === "registered" ? { kind: "unknown" } : nextDeadline(e.options, now);
    const applySoon = deadline.kind === "date" && deadline.daysLeft <= 7;
    const start = e.startDate ? dayDiff(e.startDate, now) : null;
    const going = (e.status === "going" || e.status === "registered") && start !== null && start <= TODAY_WINDOW_DAYS;
    if (!applySoon && !going) return [];
    const status = EVENT_STATUS_STYLE[e.status].label;
    return [
      {
        key: e.id,
        title: e.title,
        // 오른쪽 하나에는 지금 더 급한 날짜만: 신청 마감이 가까우면 그것, 아니면 행사일
        meta: [status, eventDateLabel(e.startDate, e.endDate), applySoon ? null : e.venue].filter(Boolean).join(" · "),
        href: `/events/${e.id}`,
        due: applySoon ? `신청 마감 ${deadline.daysLeft === 0 ? "오늘" : `D-${deadline.daysLeft}`}` : eventDdayLabel(e.startDate, e.endDate, now),
        urgent: applySoon || (start !== null && start <= 1),
        sort: applySoon ? deadline.daysLeft : (start ?? 99),
      },
    ];
  });
  items.sort((a, b) => a.sort - b.sort);
  return { pending, count: items.length, items: items.slice(0, ITEMS).map(({ sort: _s, ...r }) => r) };
}

/** 1차 분류 대기열: 공고 목록 "분류 전" 탭·상세의 분류 바와 같은 순서 */
async function triageCard(me: CurrentUser, now: Date) {
  const [queue, today] = await Promise.all([
    unsortedQueue(now),
    prisma.application.count({
      where: { companyId: me.companyId, status: { in: UNSORTED }, announcement: { AND: [homeOpen(now), { firstSeenAt: { gte: kstDayStart(now) } }] } },
    }),
  ]);
  return { count: queue.length, today, firstId: queue[0] ?? null };
}

const settle = <T>(p: Promise<T>): Promise<T | null> =>
  p.catch((e) => {
    console.error("[home] 오늘 할 일 조회 실패", e);
    return null;
  });

/** 오늘 할 일 카드 전부. 각 카드는 실패하면 null */
export async function getToday(me: CurrentUser, now: Date, urgentId: Promise<string | null>) {
  const [requests, drafts, tracking, events, triage] = await Promise.all([
    settle(requestsCard(me, now)),
    settle(draftsCard(me, now, urgentId)),
    settle(trackingCard(me, now)),
    settle(eventsCard(me, now)),
    settle(triageCard(me, now)),
  ]);
  return { requests, drafts, tracking, events, triage };
}
export type Today = Awaited<ReturnType<typeof getToday>>;
