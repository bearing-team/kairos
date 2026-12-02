import Link from "next/link";
import type { ReactNode } from "react";
import { CalendarDays, ChevronRight, Clock3, FileText, Inbox, ListChecks, type LucideIcon } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";
import type { Today, TodayCard, TodayItem } from "@/server/home";

/**
 * 홈 "오늘 할 일": 다른 메뉴의 내 차례를 모아 각 화면으로 잇는다 (docs/plans/home.md 3절).
 * 할 일이 있는 카드만 그린다(빈 카드 금지). 조회가 실패한 카드는 그 카드만 안내한다
 */
export function TodaySection({ today }: { today: Today }) {
  const { requests, drafts, tracking, events, triage } = today;
  const cards: ReactNode[] = [];

  if (requests === null) cards.push(<FailedCard key="requests" icon={Inbox} title="내 차례" />);
  else if (requests.count)
    cards.push(<ListCard key="requests" icon={Inbox} title="내 차례" card={requests} more={{ href: "/requests", label: "요청 모두 보기" }} />);

  if (drafts === null) cards.push(<FailedCard key="drafts" icon={FileText} title="진행 중인 초안" />);
  else if (drafts.items.length)
    cards.push(<ListCard key="drafts" icon={FileText} title="진행 중인 초안" card={drafts} more={{ href: "/board", label: "보드에서 모두 보기" }} />);

  if (tracking === null) cards.push(<FailedCard key="tracking" icon={Clock3} title="지원 일정" />);
  else if (tracking.count)
    cards.push(<ListCard key="tracking" icon={Clock3} title="지원 일정" card={tracking} more={{ href: "/history", label: "지원 현황 보기" }} />);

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
    <section aria-labelledby="today" className="flex flex-col gap-4">
      <h2 id="today" className="m-0 text-[20px] leading-[1.4] font-bold">
        오늘 할 일
      </h2>
      {cards.length ? (
        // 넓은 화면은 3열이 딱 맞을 때만 3열 (4장이면 2×2로, 한 장만 남지 않게)
        <div className={`grid grid-cols-1 gap-5 md:grid-cols-2 ${cards.length % 3 === 0 ? "xl:grid-cols-3" : ""}`}>{cards}</div>
      ) : (
        <p className="m-0 rounded-xl border border-line bg-surface px-6 py-5 text-[14px] leading-[1.7] text-ink-2">
          오늘 챙길 일이 없어요. 요청·초안·지원 일정·행사가 생기면 여기에 모아 드려요.
        </p>
      )}
    </section>
  );
}

const card = "animate-rise flex min-w-0 flex-col gap-3 rounded-xl border border-line bg-surface p-6";

function CardTitle({ icon: Icon, title, count }: { icon: LucideIcon; title: string; count?: number }) {
  return (
    <h3 className="m-0 flex items-center gap-2 text-[15px] leading-[1.5] font-bold">
      <Icon size={18} strokeWidth={2} aria-hidden="true" className="flex-none text-ink-3" />
      {title}
      {count ? (
        <span className="flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-chip px-1.5 text-[12px] font-semibold text-ink-2">
          {count}
          <span className="sr-only">건</span>
        </span>
      ) : null}
    </h3>
  );
}

function MoreLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="mt-auto inline-flex w-fit items-center gap-0.5 pt-1 text-[13px] font-semibold text-accent hover:text-accent-hover">
      {label}
      <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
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
      <MoreLink {...more} />
    </article>
  );
}

function Row({ i }: { i: TodayItem }) {
  return (
    <li className="border-t border-line first:border-t-0">
      <Link href={i.href} className="group -mx-2 flex items-start justify-between gap-3 rounded-md px-2 py-2.5 transition-colors duration-[120ms] hover:bg-surface-subtle">
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="line-clamp-2 text-[14px] leading-[1.5] font-semibold text-ink group-hover:underline group-hover:underline-offset-4">{i.title}</span>
          {i.meta ? <span className="line-clamp-2 text-[13px] leading-[1.5] text-ink-3">{i.meta}</span> : null}
        </span>
        {i.due ? <span className={`flex-none pt-0.5 text-[12px] font-bold whitespace-nowrap ${i.urgent ? "text-urgent-text" : "text-ink-2"}`}>{i.due}</span> : null}
      </Link>
    </li>
  );
}

function TriageCard({ count, today, firstId }: { count: number; today: number; firstId: string | null }) {
  return (
    <article className={card}>
      <CardTitle icon={ListChecks} title="새 공고 분류" />
      <p className="m-0 text-[14px] leading-[1.6] text-ink-2">
        분류 전 공고 <b className="font-bold text-ink">{count}건</b>
        {today ? ` · 오늘 들어온 ${today}건` : ""}
        <br />
        <span className="text-[13px] text-ink-3">적합도 높은 순으로 하나씩 보고 관심 / 관심 없음을 골라요</span>
      </p>
      <div className="mt-auto flex flex-wrap items-center gap-3 pt-1">
        {firstId ? (
          <Link href={`/announcements/${firstId}`} className={buttonClass("soft", "sm", "h-9 text-[13px]")}>
            분류 시작
          </Link>
        ) : null}
        <Link href="/announcements?status=unsorted" className="text-[13px] font-semibold text-accent hover:text-accent-hover">
          분류 전 공고 보기
        </Link>
      </div>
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

/** 오늘 할 일 로딩: 카드 모양 3장 */
export function TodaySkeleton() {
  return (
    <section aria-hidden="true" className="flex flex-col gap-4">
      <span className="h-7 w-28 animate-pulse rounded-full bg-track" />
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((k) => (
          <div key={k} className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-6">
            <span className="h-5 w-24 animate-pulse rounded-full bg-track" />
            <span className="h-4 w-full animate-pulse rounded-full bg-track" />
            <span className="h-4 w-2/3 animate-pulse rounded-full bg-track" />
          </div>
        ))}
      </div>
    </section>
  );
}
