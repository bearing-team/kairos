import { Suspense } from "react";
import Link from "next/link";
import { Files, Plus } from "lucide-react";
import { PageHeader, PageHeaderSkeleton } from "@/components/layout/PageHeader";
import { memberName } from "@/components/tracking/SubmissionFields";
import { DueRow, TrackingRow } from "@/components/tracking/TrackingRow";
import { buttonClass } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkTabs } from "@/components/ui/LinkTabs";
import { SearchInput } from "@/components/ui/SearchInput";
import { kstYmd } from "@/lib/kst";
import { isDueSoon, needsAttention } from "@/lib/tracking";
import { companyMembers } from "@/server/requests";
import { requireUser } from "@/server/session";
import { listTracking, TRACKING_TABS, type TrackingRowData, type TrackingTab } from "@/server/tracking/store";

export const metadata = { title: "지원 현황 · Kairos" };

type SP = Promise<{ tab?: string; q?: string }>;

const TAB_LABEL: Record<TrackingTab, string> = { waiting: "결과 대기", pass: "선정", fail: "미선정", all: "전체" };
const EMPTY: Record<TrackingTab, string> = { waiting: "결과를 기다리는 지원이 없어요", pass: "선정된 지원이 없어요", fail: "미선정된 지원이 없어요", all: "아직 제출한 지원이 없어요" };

export default function HistoryPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<PageHeaderSkeleton />}>
      <History searchParams={searchParams} />
    </Suspense>
  );
}

type Due = { a: TrackingRowData; item: TrackingRowData["schedule"][number] };

/** 급한 것 하나만: 확인할 결과 → 확인할 일정 → 30일 안의 일정 → 기다리는 건수 */
function headline(all: TrackingRowData[], due: Due[]): string {
  const apps = (type: "result" | "confirm") => new Set(due.filter((d) => d.item.type === type).map((d) => d.a.id)).size;
  if (apps("result")) return `결과를 확인할 지원이 ${apps("result")}건 있어요`;
  if (apps("confirm")) return `일정을 확인할 지원이 ${apps("confirm")}건 있어요`;
  const next = due[0]?.item;
  if (next?.daysLeft === 0) return "오늘 챙길 일정이 있어요";
  if (next?.date) {
    const { month, day } = kstYmd(next.date);
    return `다음 일정은 ${month}월 ${day}일이에요`;
  }
  const waiting = all.filter((a) => a.status === "submitted").length;
  return waiting ? `결과를 기다리는 지원이 ${waiting}건 있어요` : all.length ? "기다리는 결과가 없어요" : "제출한 지원을 모아 봐요";
}

async function History({ searchParams }: { searchParams: SP }) {
  const me = await requireUser();
  const sp = await searchParams;
  const tab = TRACKING_TABS.find((t) => t === sp.tab) ?? "waiting";
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const now = new Date();
  const [{ all, rows, counts }, members] = await Promise.all([listTracking(me, tab, q, now), companyMembers(me.companyId)]);

  const names = new Map(members.map((m) => [m.id, memberName(m)]));
  const order = (d: Due) => (d.item.type === "result" ? 0 : d.item.type === "confirm" ? 1 : 2);
  const due = all
    .flatMap((a) => a.schedule.filter(isDueSoon).map((item): Due => ({ a, item })))
    .sort((x, y) => order(x) - order(y) || (x.item.date?.getTime() ?? 0) - (y.item.date?.getTime() ?? 0) || (x.item.time ?? "").localeCompare(y.item.time ?? ""));
  const attention = due.filter((d) => needsAttention(d.item)).length;
  const href = (t: TrackingTab) => {
    const p = new URLSearchParams({ ...(t === "waiting" ? {} : { tab: t }), ...(q ? { q } : {}) }).toString();
    return p ? `/history?${p}` : "/history";
  };

  return (
    <>
      <PageHeader
        eyebrow="지원 현황"
        title={headline(all, due)}
        actions={
          <div className="flex w-full flex-col gap-2 md:w-auto md:flex-row">
            <Link href="/history/notices" className={buttonClass("soft", "md", "w-full md:w-auto")}>
              <Files size={16} strokeWidth={2.2} aria-hidden="true" />
              결과 안내문 모아 보기
            </Link>
            <Link href="/history/new" className={buttonClass("primary", "md", "w-full md:w-auto")}>
              <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
              제출한 지원 추가
            </Link>
          </div>
        }
      />

      {due.length ? (
        <section aria-labelledby="due" className="flex flex-col gap-3">
          <h2 id="due" className="m-0 flex items-center gap-2 text-[20px] font-bold">
            챙길 일정
            {attention ? <span className="rounded-full bg-[var(--status-review-bg)] px-2.5 py-0.5 text-[12px] font-semibold text-urgent-text">확인 필요 {attention}</span> : null}
          </h2>
          <ul className="m-0 list-none overflow-hidden rounded-xl border border-line bg-surface p-0">
            {due.map(({ a, item }) => (
              <DueRow key={`${a.id}:${item.key}`} a={a} item={item} attendees={item.attendeeIds.flatMap((id) => names.get(id) ?? [])} />
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-label="제출한 지원" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <LinkTabs label="결과 구분" current={tab} items={TRACKING_TABS.map((t) => ({ key: t, label: `${TAB_LABEL[t]} ${counts[t]}`, href: href(t) }))} />
          <form action="/history" role="search" className="w-full md:w-auto">
            {tab === "waiting" ? null : <input type="hidden" name="tab" value={tab} />}
            <SearchInput key={q} defaultValue={q} label="제출한 지원 검색" />
          </form>
        </div>
        {rows.length ? (
          <ul className="m-0 list-none overflow-hidden rounded-xl border border-line bg-surface p-0">
            {rows.map((a) => (
              <TrackingRow key={a.id} a={a} />
            ))}
          </ul>
        ) : (
          <EmptyState
            title={q ? "찾는 지원이 없어요" : EMPTY[tab]}
            description={q ? "다른 이름으로 찾거나 전체 탭에서 확인해 보세요." : all.length ? undefined : "초안을 제출 완료로 표시하거나, 이미 낸 지원을 추가하면 여기에 모여요."}
          />
        )}
      </section>
    </>
  );
}
