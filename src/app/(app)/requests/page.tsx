import { Suspense, type ReactNode } from "react";
import { PageHeader, PageHeaderSkeleton } from "@/components/layout/PageHeader";
import { LinkTabs } from "@/components/ui/LinkTabs";
import { EmptyState } from "@/components/ui/EmptyState";
import { RequestCard } from "@/components/requests/RequestCard";
import { OwnedCard, RoundCard } from "@/components/requests/TurnCards";
import { RequestToastProvider } from "@/components/requests/RequestToast";
import { toRequestView } from "@/components/requests/view";
import { dueSummary } from "@/lib/requests";
import { requireUser } from "@/server/session";
import { closedWork, myTurn, waitingOn } from "@/server/requests";

export const metadata = { title: "요청 · Kairos" };

type SP = Promise<{ tab?: string }>;

export default function RequestsPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<PageHeaderSkeleton />}>
      <Requests searchParams={searchParams} />
    </Suspense>
  );
}

async function Requests({ searchParams }: { searchParams: SP }) {
  const me = await requireUser();
  const { tab: t } = await searchParams;
  const tab = t === "waiting" || t === "closed" ? t : "mine";
  const [mine, waiting, closed] = await Promise.all([myTurn(me), waitingOn(me), tab === "closed" ? closedWork(me) : []]);
  const now = new Date();
  const card = (r: Parameters<typeof toRequestView>[0]) => <RequestCard key={r.id} r={toRequestView(r, me.id, now)} />;
  const count = (n: number) => (n ? ` ${n}` : "");
  // 받은 일이 쌓였을 때 무엇부터 할지: 기한 지난 일·오늘까지인 일 (담당한 초안은 공고 마감)
  const due = dueSummary([...mine.reviews, ...mine.helps, ...mine.owned], now);
  const eyebrow =
    due.overdue || due.today ? (
      <>
        {due.overdue ? <span className="font-semibold text-urgent-text">기한 지난 일 {due.overdue}개</span> : null}
        {due.overdue && due.today ? " · " : null}
        {due.today ? <span className="font-semibold text-ink-2">오늘까지 {due.today}개</span> : null}
      </>
    ) : (
      "같은 회사 구성원과 주고받는 리뷰와 도움 요청"
    );

  return (
    <RequestToastProvider>
      <PageHeader eyebrow={eyebrow} title={mine.count ? `지금 내 차례인 일이 ${mine.count}개 있어요` : "지금 내 차례인 일이 없어요"} />
      <LinkTabs
        label="요청"
        current={tab}
        items={[
          { key: "mine", label: `내 차례${count(mine.count)}`, href: "/requests" },
          { key: "waiting", label: `기다리는 일${count(waiting.count)}`, href: "/requests?tab=waiting" },
          { key: "closed", label: "끝난 일", href: "/requests?tab=closed" },
        ]}
      />

      {tab === "mine" ? (
        mine.count ? (
          <>
            <Group title="리뷰할 초안" count={mine.reviews.length}>
              {mine.reviews.map(card)}
            </Group>
            <Group title="부탁받은 일" count={mine.helps.length}>
              {mine.helps.map(card)}
            </Group>
            <Group title="내가 담당한 초안" count={mine.owned.length}>
              {mine.owned.map((o) => (
                <OwnedCard key={o.id} o={o} now={now} />
              ))}
            </Group>
          </>
        ) : (
          <EmptyState title="지금 할 일이 없어요" description="리뷰나 도움을 요청받거나, 내가 담당한 초안이 내 차례가 되면 여기에 보여요." />
        )
      ) : tab === "waiting" ? (
        waiting.count ? (
          <>
            <Group title="리뷰" count={waiting.rounds.length}>
              {waiting.rounds.map((r) => (
                <RoundCard key={r.id} r={r} now={now} />
              ))}
            </Group>
            <Group title="도움 요청" count={waiting.helps.length}>
              {waiting.helps.map(card)}
            </Group>
          </>
        ) : (
          <EmptyState title="기다리는 일이 없어요" description="초안 화면에서 리뷰나 도움을 요청하면, 답이 올 때까지 여기에 보여요." />
        )
      ) : closed.length ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{closed.map((c) => (c.kind === "request" ? card(c.request) : <RoundCard key={c.round.id} r={c.round} now={now} />))}</div>
      ) : (
        <EmptyState title="끝난 일이 없어요" description="완료·거절·취소한 요청과 답이 끝난 리뷰가 최근 순서로 여기에 남아요." />
      )}
    </RequestToastProvider>
  );
}

function Group({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  if (!count) return null;
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="m-0 text-[18px] font-bold">
        {title} <span className="text-ink-3">{count}</span>
      </h2>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{children}</div>
    </section>
  );
}
