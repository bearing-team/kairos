import { Suspense } from "react";
import Link from "next/link";
import { CalendarPlus, Rss } from "lucide-react";
import { PageHeader, PageHeaderSkeleton } from "@/components/layout/PageHeader";
import { EventAttention } from "@/components/events/EventAttention";
import { EventRow } from "@/components/events/EventRow";
import { buttonClass } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkTabs } from "@/components/ui/LinkTabs";
import { eventMonthLabel } from "@/lib/events";
import { EVENT_TABS, eventAttention, listEvents, type EventRowData, type EventTab } from "@/server/events/store";
import { requireUser } from "@/server/session";

export const metadata = { title: "행사 · Kairos" };

type SP = Promise<{ tab?: string }>;

const TAB_LABEL: Record<EventTab, string> = { pending: "검토 전", going: "갈 행사", all: "전체", past: "지난 행사" };
const EMPTY: Record<EventTab, string> = { pending: "검토할 행사가 없어요", going: "가기로 한 행사가 없어요", all: "예정된 행사가 없어요", past: "지난 행사가 없어요" };

export default function EventsPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<PageHeaderSkeleton />}>
      <Events searchParams={searchParams} />
    </Suspense>
  );
}

/** 시작일의 달로 묶는다 (목록이 이미 날짜순이라 이어진 줄끼리) */
function byMonth(rows: EventRowData[], now: Date) {
  const groups: { label: string; rows: EventRowData[] }[] = [];
  for (const r of rows) {
    const label = eventMonthLabel(r.startDate, now);
    const last = groups.at(-1);
    if (last?.label === label) last.rows.push(r);
    else groups.push({ label, rows: [r] });
  }
  return groups;
}

async function Events({ searchParams }: { searchParams: SP }) {
  const me = await requireUser();
  const sp = await searchParams;
  const tab = EVENT_TABS.find((t) => t === sp.tab) ?? "pending";
  const now = new Date();
  const [{ rows, counts }, attention] = await Promise.all([listEvents(me, tab, now), tab === "past" ? null : eventAttention(me, now)]);
  const groups = byMonth(rows, now);

  return (
    <>
      <PageHeader
        eyebrow="갈 만한 행사를 모으고 누가 갈지 정해요"
        title="행사"
        actions={
          <div className="flex w-full gap-2 md:w-auto">
            <Link href="/events/sources" className={buttonClass("soft", "md", "flex-1 md:flex-none")}>
              <Rss size={16} strokeWidth={2.2} aria-hidden="true" />
              행사 소스
            </Link>
            <Link href="/events/new" className={buttonClass("primary", "md", "flex-[2] md:flex-none")}>
              <CalendarPlus size={16} strokeWidth={2.2} aria-hidden="true" />
              행사 추가하기
            </Link>
          </div>
        }
      />
      {attention ? <EventAttention {...attention} /> : null}
      <LinkTabs
        label="행사 구분"
        current={tab}
        items={EVENT_TABS.map((t) => ({ key: t, label: `${TAB_LABEL[t]}${counts[t] ? ` ${counts[t]}` : ""}`, href: t === "pending" ? "/events" : `/events?tab=${t}` }))}
      />
      {rows.length ? (
        <div className="flex flex-col gap-6">
          {groups.map((g, i) => (
            <section key={`${g.label}-${i}`} aria-labelledby={`month-${i}`} className="flex flex-col gap-3">
              <h2 id={`month-${i}`} className="m-0 text-[15px] font-bold text-ink-2">
                {g.label} <span className="text-[13px] font-semibold text-ink-3">{g.rows.length}개</span>
              </h2>
              <ul className="m-0 list-none overflow-hidden rounded-xl border border-line bg-surface p-0">
                {g.rows.map((e) => (
                  <EventRow key={e.id} e={e} now={now} />
                ))}
              </ul>
            </section>
          ))}
          {rows.length >= 200 ? <p className="m-0 text-[13px] text-ink-3">가까운 200개까지만 보여요.</p> : null}
        </div>
      ) : (
        <EmptyState
          title={EMPTY[tab]}
          description={tab === "past" ? undefined : "행사 주소나 받은 안내문을 붙여 넣으면 일정과 참가 방식을 정리해요. 행사 목록 페이지를 행사 소스로 연결하면 매일 새 행사를 가져와요."}
          action={
            tab === "past" ? null : (
              <Link href="/events/new" className={buttonClass("primary", "md")}>
                <CalendarPlus size={16} strokeWidth={2.2} aria-hidden="true" />
                행사 추가하기
              </Link>
            )
          }
        />
      )}
    </>
  );
}
