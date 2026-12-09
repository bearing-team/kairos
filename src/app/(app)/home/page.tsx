import { Suspense } from "react";
import Link from "next/link";
import { AlertTriangle, Info, Plus, Rss } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { LinkTabs } from "@/components/ui/LinkTabs";
import { EmptyState } from "@/components/ui/EmptyState";
import { buttonClass } from "@/components/ui/Button";
import { AnnouncementRow } from "@/components/announcements/AnnouncementRow";
import { FocusHeroCard } from "@/components/home/FocusHeroCard";
import { NewMatchCard, UrgentCard } from "@/components/home/SideCards";
import { DraftsPanel, Shortcuts, TodaySection, TodaySkeleton } from "@/components/home/TodaySection";
import { Panel, PanelLink } from "@/components/ui/Panel";
import { HomeSkeleton } from "@/components/home/HomeSkeleton";
import { HOME_PATH } from "@/lib/routes";
import { formatKstHeaderDate } from "@/lib/kst";
import { SOURCE_LABEL } from "@/lib/sources";
import { requireUser } from "@/server/session";
import { scoreBacklog } from "@/server/matches";
import { getHomeData, getToday, HOME_TABS, sourceProblems, TAB_MORE_HREF, type HomeTab, type Today } from "@/server/home";
import { llmConfigured } from "@/server/llm";

type SP = { tab?: string };

export default function HomePage({ searchParams }: { searchParams: Promise<SP> }) {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <HomeContent searchParams={searchParams} />
    </Suspense>
  );
}

const TAB_LABEL: Record<HomeTab, string> = { focus: "이번 주", all: "전체", new: "새 공고", progress: "진행 중", excluded: "제외" };
const TAB_EMPTY: Record<HomeTab, string> = {
  focus: "이번 주에 마감되거나 적합도 85점 이상인 공고가 없어요.",
  all: "해당하는 공고가 없어요.",
  new: "분류할 새 공고가 없어요.",
  progress: "초안을 쓰거나 리뷰 중인 공고가 없어요. 마음에 드는 공고에서 초안 만들기를 눌러 보세요.",
  excluded: "제외한 공고가 없어요.",
};
const TAB_MORE: Record<HomeTab, (n: number) => string> = {
  focus: () => "마감 빠른 순으로 전체 공고 보기",
  all: (n) => `전체 공고 ${n}건 모두 보기`,
  new: (n) => `분류 전 공고 ${n}건 모두 보기`,
  progress: (n) => `진행 중인 공고 ${n}건 모두 보기`,
  excluded: (n) => `제외한 공고 ${n}건 모두 보기`,
};
const tabHref = (k: HomeTab) => (k === "all" ? HOME_PATH : `${HOME_PATH}?tab=${k}`);

async function HomeContent({ searchParams }: { searchParams: Promise<SP> }) {
  const me = await requireUser();
  const sp = await searchParams;
  const tab: HomeTab = HOME_TABS.includes(sp.tab as HomeTab) ? (sp.tab as HomeTab) : "all";
  const now = new Date();

  // 오늘 할 일은 히어로를 기다리지 않고 바로 조회를 보낸다 (마감 임박 id만 나중에 받아 겹치는 줄을 뺀다)
  const home = getHomeData(me, tab, now);
  const today = getToday(
    me,
    now,
    home.then((d) => d.urgent?.id ?? null, () => null),
  );
  const [d, backlog, problems] = await Promise.all([home, scoreBacklog(now), sourceProblems()]);
  const hasAny = d.tabCounts.all > 0;
  const hasSide = !!(d.urgent || d.fresh);

  return (
    <>
      <PageHeader
        eyebrow={`${formatKstHeaderDate(now)} · 오늘 새 공고 ${d.todayNew}건`}
        title={
          d.focusCount > 0 ? (
            <>
              이번 주에 챙길 공고가{" "}
              <Link href={`${tabHref("focus")}#recommended`} className="text-accent-text underline decoration-accent/30 decoration-2 underline-offset-[6px] hover:decoration-accent">
                {d.focusCount}개
              </Link>{" "}
              있어요
            </>
          ) : (
            "이번 주에 챙길 공고가 아직 없어요"
          )
        }
        actions={
          // 아침 확인에는 필요 없는 관리 행동이라 휴대폰에서는 숨긴다 (사이드바·탭바에서 갈 수 있음)
          <div className="hidden gap-2 md:flex">
            <Link href="/announcements/sources" className={buttonClass("outline", "md")}>
              <Rss size={16} strokeWidth={2} aria-hidden="true" />
              공고 소스
            </Link>
            <Link href="/announcements/new" className={buttonClass("ink", "md")}>
              <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
              공고 추가
            </Link>
          </div>
        }
      />

      {problems.failing.length || problems.boards ? (
        <p role="status" className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg px-4 py-3 text-[13px] text-urgent-text" style={{ background: "var(--status-review-bg)" }}>
          <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" className="flex-none" />
          {[
            problems.failing.length ? `${problems.failing.map((s) => SOURCE_LABEL[s]).join("·")} 불러오기에 실패했어요` : null,
            problems.boards ? `게시판 ${problems.boards}곳 확인에 실패했어요` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
          <Link href="/announcements/sources" className="font-semibold underline underline-offset-2">
            공고 소스 보기
          </Link>
        </p>
      ) : null}

      {backlog > 0 ? (
        <p role="status" className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-surface-subtle px-4 py-3 text-[13px] text-ink-2">
          <Info size={16} strokeWidth={2} aria-hidden="true" className="flex-none text-ink-3" />
          {llmConfigured() ? (
            `적합도 점수를 매기는 중이에요 · 남은 ${backlog}건`
          ) : (
            <>
              Anthropic 연결 키가 없어 적합도 점수 없이 규칙 검사만 했어요 · 점수 대기 {backlog}건
              <Link href="/company?tab=keys" className="font-semibold text-accent underline underline-offset-2">
                연결 키 넣기
              </Link>
            </>
          )}
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-5">
          {hasAny ? (
            d.hero || hasSide ? (
              <Panel id="focus" title="이번 주 포커스" action={{ href: `${tabHref("focus")}#recommended`, label: "이번 주 공고 보기" }}>
                <div className="flex flex-wrap gap-3">
                  {d.hero ? <FocusHeroCard r={d.hero} now={now} progress={d.heroProgress} /> : null}
                  {d.urgent ? <UrgentCard r={d.urgent} now={now} turn={d.urgentTurn} progress={d.urgentProgress} /> : null}
                  {d.fresh ? <NewMatchCard r={d.fresh} now={now} /> : null}
                </div>
              </Panel>
            ) : null
          ) : (
            <EmptyState
              title="이번 주에 새로 맞는 공고가 없어요"
              description="공고 소스를 연결하고 가져오면 우리 회사에 잘 맞는 순서로 여기에 모아 드려요."
              action={
                <Link href="/announcements/sources" className={buttonClass("primary", "md")}>
                  공고 소스 보기
                </Link>
              }
            />
          )}

          {hasAny ? (
            <dl className="m-0 grid grid-cols-3 overflow-hidden rounded-xl border border-line bg-surface">
              {(
                [
                  ["분류 전 공고", d.tabCounts.new, tabHref("new")],
                  ["진행 중", d.tabCounts.progress, tabHref("progress")],
                  ["이번 주 챙길 공고", d.focusCount, tabHref("focus")],
                ] as const
              ).map(([k, v, href]) => (
                <div key={k} className="min-w-0 border-line-inner [&+&]:border-l">
                  <Link href={`${href}#recommended`} className="flex h-full flex-col gap-1 px-4 py-4 transition-colors duration-[120ms] hover:bg-row-hover md:px-5">
                    <dt className="text-[12px] text-ink-3 md:text-[13px]">{k}</dt>
                    <dd className="m-0 text-[24px] leading-[1.1] font-medium tracking-[-0.02em] tabular-nums md:text-[30px]">
                      {v}
                      <span className="ml-0.5 text-[13px] font-medium text-ink-3">건</span>
                    </dd>
                  </Link>
                </div>
              ))}
            </dl>
          ) : null}

          {hasAny ? (
            <Panel
              id="recommended"
              title="추천 공고"
              action={d.tabCounts[tab] > d.list.length ? <PanelLink href={TAB_MORE_HREF[tab]} label={TAB_MORE[tab](d.tabCounts[tab])} /> : null}
            >
              <LinkTabs label="상태 필터" current={tab} items={HOME_TABS.map((k) => ({ key: k, label: `${TAB_LABEL[k]} ${d.tabCounts[k]}`, href: tabHref(k) }))} />
              {d.list.length ? (
                <div className="overflow-hidden rounded-lg border border-line bg-surface">
                  <ul className="m-0 list-none p-0">
                    {d.list.map((r) => (
                      <AnnouncementRow key={r.id} r={r} now={now} />
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="m-0 rounded-lg border border-line bg-surface px-6 py-10 text-center text-[14px] text-ink-3">{TAB_EMPTY[tab]}</p>
              )}
            </Panel>
          ) : null}

          <Suspense fallback={null}>
            <DraftsBlock today={today} />
          </Suspense>
        </div>

        {/* 휴대폰·태블릿에서는 오늘 할 일을 포커스 위로 (첫 화면에서 할 일이 보이게) */}
        <aside aria-label="오늘 할 일과 바로 가기" className="order-first flex min-w-0 flex-col gap-5 xl:order-none">
          <Suspense fallback={<TodaySkeleton />}>
            <TodayBlock today={today} />
          </Suspense>
          <div className="hidden xl:block">
            <Shortcuts />
          </div>
        </aside>
      </div>
    </>
  );
}

async function TodayBlock({ today }: { today: Promise<Today> }) {
  return <TodaySection today={await today} />;
}

async function DraftsBlock({ today }: { today: Promise<Today> }) {
  return <DraftsPanel drafts={(await today).drafts} />;
}
