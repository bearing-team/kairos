import { Suspense } from "react";
import Link from "next/link";
import { CalendarPlus, Rss } from "lucide-react";
import { PageHeader, PageHeaderSkeleton } from "@/components/layout/PageHeader";
import { EventRow } from "@/components/events/EventRow";
import { buttonClass } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkTabs } from "@/components/ui/LinkTabs";
import { EVENT_TABS, listEvents, type EventTab } from "@/server/events/store";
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

async function Events({ searchParams }: { searchParams: SP }) {
  const me = await requireUser();
  const sp = await searchParams;
  const tab = EVENT_TABS.find((t) => t === sp.tab) ?? "pending";
  const now = new Date();
  const { rows, counts } = await listEvents(me, tab, now);

  return (
    <>
      <PageHeader
        eyebrow="갈 만한 행사를 모으고 누가 갈지 정해요"
        title="행사"
        actions={
          <div className="flex w-full flex-col gap-2 md:w-auto md:flex-row">
            <Link href="/events/sources" className={buttonClass("soft", "md", "w-full md:w-auto")}>
              <Rss size={16} strokeWidth={2.2} aria-hidden="true" />
              행사 소스
            </Link>
            <Link href="/events/new" className={buttonClass("primary", "md", "w-full md:w-auto")}>
              <CalendarPlus size={16} strokeWidth={2.2} aria-hidden="true" />
              행사 추가하기
            </Link>
          </div>
        }
      />
      <LinkTabs
        label="행사 구분"
        current={tab}
        items={EVENT_TABS.map((t) => ({ key: t, label: `${TAB_LABEL[t]}${counts[t] ? ` ${counts[t]}` : ""}`, href: t === "pending" ? "/events" : `/events?tab=${t}` }))}
      />
      {rows.length ? (
        <ul className="m-0 list-none overflow-hidden rounded-xl border border-line bg-surface p-0">
          {rows.map((e) => (
            <EventRow key={e.id} e={e} now={now} />
          ))}
        </ul>
      ) : (
        <EmptyState title={EMPTY[tab]} description={tab === "past" ? undefined : "행사 주소나 받은 안내문을 붙여 넣으면 일정과 참가 방식을 정리해요."} />
      )}
    </>
  );
}
