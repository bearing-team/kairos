import { Suspense } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, ExternalLink, LoaderCircle } from "lucide-react";
import { AddEventSource } from "@/components/events/AddEventSource";
import { EventSourceActions } from "@/components/events/EventSourceActions";
import { SuggestedEventSources } from "@/components/events/SuggestedEventSources";
import { DraftPoller } from "@/components/draft/DraftPoller";
import { PageHeader, PageHeaderSkeleton } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { SUGGESTED_EVENT_SOURCES, isSuggestedConnected } from "@/lib/eventSources";
import { formatKstRelative } from "@/lib/format";
import { isCheckingSource } from "@/server/events/sources";
import { listEventSources, type EventSourceRow } from "@/server/events/store";
import { requireUser } from "@/server/session";

export const metadata = { title: "행사 소스 · Kairos" };

type SP = Promise<{ url?: string | string[] }>;

export default function EventSourcesPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <Link href="/events" className="-mb-4 inline-flex w-fit items-center gap-1 text-[13px] font-semibold text-ink-3 hover:text-ink">
        <ArrowLeft size={14} strokeWidth={2.2} aria-hidden="true" />
        행사
      </Link>
      <Suspense fallback={<PageHeaderSkeleton />}>
        <Sources searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Sources({ searchParams }: { searchParams: SP }) {
  const me = await requireUser();
  const sp = await searchParams;
  const url = typeof sp.url === "string" ? sp.url.slice(0, 2000) : "";
  const now = new Date();
  const rows = await listEventSources(me);

  return (
    <>
      <PageHeader eyebrow="매일 아침 8시 20분에 새 행사를 찾아 '검토 전'에 넣어요" title="행사 소스" />
      <DraftPoller active={rows.some((s) => isCheckingSource(s, now))} everyMs={4000} />
      <SuggestedEventSources items={SUGGESTED_EVENT_SOURCES.map((x) => ({ ...x, connected: isSuggestedConnected(x, rows) }))} />
      <AddEventSource key={url} url={url} />
      {rows.length ? (
        <ul className="m-0 list-none rounded-xl border border-line bg-surface p-0">
          {rows.map((s) => (
            <SourceRow key={s.id} s={s} now={now} />
          ))}
        </ul>
      ) : (
        <EmptyState title="등록한 행사 소스가 없어요" description="행사 목록 주소를 등록하면 바로 한 번 찾고, 그다음부터 매일 새로 올라온 행사만 가져와요." />
      )}
    </>
  );
}

function SourceRow({ s, now }: { s: EventSourceRow; now: Date }) {
  const checking = isCheckingSource(s, now);
  return (
    <li className="flex flex-col gap-3 border-b border-line px-5 py-4 last:border-b-0 md:flex-row md:items-center md:gap-4 md:px-6">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 text-[15px] font-semibold break-words text-ink">{s.name}</span>
          {s.enabled ? null : <span className="flex h-6 items-center rounded-full bg-chip px-2.5 text-[12px] font-semibold text-ink-2">꺼짐</span>}
        </div>
        {s.kind === "bizinfo_api" ? (
          <span className="text-[13px] text-ink-3">기업마당 행사정보 API · 우리 지역과 가까운 곳·전국·온라인만</span>
        ) : (
          <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex w-fit max-w-full items-center gap-1 text-[13px] text-ink-3 hover:text-ink-2">
            <span className="truncate">{new URL(s.url).hostname.replace(/^www\./, "")}</span>
            <ExternalLink size={12} strokeWidth={2} aria-hidden="true" className="flex-none" />
            <span className="sr-only">(새 창)</span>
          </a>
        )}
        <span className="text-[13px]">
          {checking ? (
            <span className="flex items-center gap-1.5 text-accent">
              <LoaderCircle size={14} strokeWidth={2.2} aria-hidden="true" className="animate-spin" />
              새 행사를 찾는 중이에요
            </span>
          ) : s.lastError ? (
            <span className="flex items-start gap-1.5 text-urgent-text">
              <AlertCircle size={14} strokeWidth={2} aria-hidden="true" className="mt-[3px] flex-none" />
              {s.lastCheckedAt ? `${formatKstRelative(s.lastCheckedAt, now)} ` : ""}확인 실패 · {s.lastError}
            </span>
          ) : s.lastCheckedAt ? (
            <span className="text-ink-2">
              {formatKstRelative(s.lastCheckedAt, now)} 확인 · {s.lastNote}
            </span>
          ) : (
            <span className="text-ink-3">아직 확인 전이에요</span>
          )}
        </span>
      </div>
      <div className="flex flex-none items-center justify-between gap-4 md:justify-end">
        <span className="text-[13px] font-semibold whitespace-nowrap text-ink-2">행사 {s._count.events}개</span>
        <EventSourceActions id={s.id} name={s.name} enabled={s.enabled} checking={checking} />
      </div>
    </li>
  );
}
