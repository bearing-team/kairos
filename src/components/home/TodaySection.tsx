import Link from "next/link";
import type { ReactNode } from "react";
import { CalendarDays, CalendarPlus, ChevronRight, Clock3, FileText, History, Inbox, Link2, ListChecks, PenLine, type LucideIcon } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";
import { Panel, panelCard } from "@/components/ui/Panel";
import type { Today, TodayCard, TodayItem } from "@/server/home";

/**
 * 홈 오른쪽 "오늘 할 일": 다른 메뉴의 내 차례를 모아 각 화면으로 잇는다 (docs/plans/home.md 3절).
 * 할 일이 있는 카드만 그린다(빈 카드 금지). 조회가 실패한 카드는 그 카드만 안내한다.
 * 진행 중인 초안은 왼쪽 칸의 패널(DraftsPanel)로 따로 그린다
 */
export function TodaySection({ today }: { today: Today }) {
  const { requests, tracking, events, triage } = today;
  const cards: ReactNode[] = [];

  if (requests === null) cards.push(<FailedCard key="requests" icon={Inbox} title="내 차례" />);
  else if (requests.count) cards.push(<ListCard key="requests" icon={Inbox} title="내 차례" card={requests} more={{ href: "/requests", label: "요청 보기" }} />);

  if (tracking === null) cards.push(<FailedCard key="tracking" icon={Clock3} title="지원 일정" />);
  else if (tracking.count) cards.push(<ListCard key="tracking" icon={Clock3} title="지원 일정" card={tracking} more={{ href: "/history", label: "지원 현황 보기" }} />);

  if (events === null) cards.push(<FailedCard key="events" icon={CalendarDays} title="행사" />);
  else if (events.count || events.pending)
    cards.push(
      <ListCard
        key="events"
        icon={CalendarDays}
        title="행사"
        card={events}
        note={events.pending ? `검토 전 행사 ${events.pending}개` : null}
        more={events.count ? { href: "/events?tab=going", label: "갈 행사 보기" } : { href: "/events", label: "검토 전 행사 보기" }}
      />,
    );

  if (triage === null) cards.push(<FailedCard key="triage" icon={ListChecks} title="새 공고 분류" />);
  else if (triage.count) cards.push(<TriageCard key="triage" count={triage.count} today={triage.today} firstId={triage.firstId} />);

  return (
    <Panel id="today" title="오늘 할 일">
      {cards.length ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-1">{cards}</div>
      ) : (
        <p className={`${panelCard} m-0 px-5 py-4 text-[13px] leading-[1.7] text-ink-2`}>오늘 챙길 일이 없어요. 요청·지원 일정·행사가 생기면 여기에 모아 드려요.</p>
      )}
    </Panel>
  );
}

/** 왼쪽 "진행 중인 초안" 패널: 초안 작성 중·리뷰 중 카드 (마감 임박 카드와 겹치는 것은 서버에서 뺀다) */
export function DraftsPanel({ drafts }: { drafts: Today["drafts"] }) {
  if (drafts !== null && !drafts.items.length) return null;
  return (
    <Panel id="drafts" title="진행 중인 초안" count={drafts?.count} action={{ href: "/board", label: "보드에서 모두 보기" }}>
      {drafts === null ? (
        <p role="status" className={`${panelCard} m-0 px-5 py-4 text-[13px] text-ink-3`}>
          불러오지 못했어요. 잠시 뒤 새로고침해 주세요
        </p>
      ) : (
        <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-3">
          {drafts.items.map((i) => (
            <li key={i.key} className="min-w-0">
              <Link href={i.href} className={`${panelCard} group h-full gap-2 p-4 transition-colors duration-[120ms] hover:bg-row-hover`}>
                <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-full bg-accent-soft text-accent-text">
                  <FileText size={15} strokeWidth={2} />
                </span>
                <span className="line-clamp-2 text-[14px] leading-[1.5] font-semibold group-hover:underline group-hover:underline-offset-4">{i.title}</span>
                {i.meta ? <span className="line-clamp-2 text-[12px] leading-[1.5] text-ink-3">{i.meta}</span> : null}
                {i.due ? <span className={`mt-auto pt-1 text-[12px] font-semibold ${i.urgent ? "text-urgent-text" : "text-ink-2"}`}>{i.due}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

const SHORTCUTS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/announcements/new", label: "주소로 공고 추가", icon: Link2 },
  { href: "/events/new", label: "행사 추가", icon: CalendarPlus },
  { href: "/history/new", label: "이미 낸 지원 기록", icon: History },
  { href: "/company", label: "회사 프로필 다듬기", icon: PenLine },
];

/** 홈 오른쪽 "바로 가기": 자주 쓰는 추가 화면 */
export function Shortcuts() {
  return (
    <Panel id="shortcuts" title="바로 가기">
      <ul className={`${panelCard} m-0 list-none p-1.5`}>
        {SHORTCUTS.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link href={href} className="group flex items-center gap-3 rounded-md px-2.5 py-2 text-[14px] font-medium transition-colors duration-[120ms] hover:bg-row-hover">
              <span aria-hidden="true" className="flex size-8 flex-none items-center justify-center rounded-full border border-dashed border-line-dashed text-ink-3">
                <Icon size={15} strokeWidth={2} />
              </span>
              <span className="flex-1">{label}</span>
              <span aria-hidden="true" className="flex size-7 items-center justify-center rounded-sm bg-surface-subtle text-ink-3 group-hover:text-ink">
                <ChevronRight size={15} strokeWidth={2} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

const card = `${panelCard} animate-rise gap-3 p-4`;

function CardTitle({ icon: Icon, title, count }: { icon: LucideIcon; title: string; count?: number }) {
  return (
    <h3 className="m-0 flex items-center gap-2.5 text-[14px] leading-[1.5] font-semibold">
      <span aria-hidden="true" className="flex size-8 flex-none items-center justify-center rounded-full border border-line text-ink-2">
        <Icon size={15} strokeWidth={2} />
      </span>
      <span className="flex-1">{title}</span>
      {count ? (
        <span className="flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-chip px-1.5 text-[12px] font-semibold text-ink-2">
          {count}
          <span className="sr-only">건</span>
        </span>
      ) : null}
    </h3>
  );
}

function WideButton({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className={buttonClass("soft", "sm", "mt-auto w-full")}>
      {label}
    </Link>
  );
}

function ListCard({ icon, title, card: c, more, note }: { icon: LucideIcon; title: string; card: TodayCard; more: { href: string; label: string }; note?: string | null }) {
  return (
    <article className={card}>
      <CardTitle icon={icon} title={title} count={c.count} />
      {c.items.length ? (
        <ul className="m-0 flex list-none flex-col p-0">
          {c.items.map((i) => (
            <Row key={i.key} i={i} />
          ))}
        </ul>
      ) : null}
      {note ? <p className="m-0 text-[13px] text-ink-3">{note}</p> : null}
      <WideButton {...more} />
    </article>
  );
}

function Row({ i }: { i: TodayItem }) {
  return (
    <li className="border-t border-line-inner first:border-t-0">
      <Link href={i.href} className="group -mx-1.5 flex items-start justify-between gap-3 rounded-md px-1.5 py-2 transition-colors duration-[120ms] hover:bg-row-hover">
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="line-clamp-2 text-[13px] leading-[1.5] font-semibold text-ink group-hover:underline group-hover:underline-offset-4">{i.title}</span>
          {i.meta ? <span className="line-clamp-2 text-[12px] leading-[1.5] text-ink-3">{i.meta}</span> : null}
        </span>
        {i.due ? <span className={`flex-none pt-0.5 text-[12px] font-bold whitespace-nowrap ${i.urgent ? "text-urgent-text" : "text-ink-2"}`}>{i.due}</span> : null}
      </Link>
    </li>
  );
}

function TriageCard({ count, today, firstId }: { count: number; today: number; firstId: string | null }) {
  return (
    <article className={card}>
      <CardTitle icon={ListChecks} title="새 공고 분류" count={count} />
      <p className="m-0 text-[13px] leading-[1.6] text-ink-2">
        분류 전 공고 <b className="font-semibold text-ink">{count}건</b>
        {today ? ` · 오늘 들어온 ${today}건` : ""}
        <br />
        <span className="text-[12px] text-ink-3">적합도 높은 순으로 하나씩 보고 관심 / 관심 없음을 골라요</span>
      </p>
      <WideButton href={firstId ? `/announcements/${firstId}` : "/announcements?status=unsorted"} label={firstId ? "분류 시작" : "분류 전 공고 보기"} />
    </article>
  );
}

function FailedCard({ icon, title }: { icon: LucideIcon; title: string }) {
  return (
    <article className={card}>
      <CardTitle icon={icon} title={title} />
      <p role="status" className="m-0 text-[13px] leading-[1.6] text-ink-3">
        불러오지 못했어요. 잠시 뒤 새로고침해 주세요
      </p>
    </article>
  );
}

/** 오늘 할 일 로딩: 패널 안 카드 2장 */
export function TodaySkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4">
      <span className="h-5 w-24 animate-pulse rounded-full bg-track" />
      {[0, 1].map((k) => (
        <div key={k} className={`${panelCard} gap-3 p-4`}>
          <span className="h-5 w-24 animate-pulse rounded-full bg-track" />
          <span className="h-4 w-full animate-pulse rounded-full bg-track" />
          <span className="h-4 w-2/3 animate-pulse rounded-full bg-track" />
        </div>
      ))}
    </div>
  );
}
