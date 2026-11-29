import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { PageHeader, PageHeaderSkeleton } from "@/components/layout/PageHeader";
import { PastSubmissionForm } from "@/components/tracking/PastSubmissionForm";
import { buttonClass } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import { StatusChip } from "@/components/ui/StatusChip";
import { kstDateString } from "@/lib/kst";
import { companyMembers } from "@/server/requests";
import { requireUser } from "@/server/session";
import { getRecordable, searchRecordable } from "@/server/tracking/store";

export const metadata = { title: "제출한 지원 추가 · Kairos" };

type SP = Promise<{ q?: string; pick?: string }>;

export default function NewTrackingPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<PageHeaderSkeleton />}>
      <NewTracking searchParams={searchParams} />
    </Suspense>
  );
}

async function NewTracking({ searchParams }: { searchParams: SP }) {
  const me = await requireUser();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const pick = typeof sp.pick === "string" ? sp.pick : "";
  const [picked, found, members] = await Promise.all([pick ? getRecordable(me, pick) : null, q && !pick ? searchRecordable(me, q) : [], companyMembers(me.companyId)]);
  const searchHref = q ? `/history/new?q=${encodeURIComponent(q)}` : "/history/new";

  return (
    <>
      <Link href="/history" className="-mb-4 inline-flex w-fit items-center gap-1.5 text-[14px] font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
        지원 현황
      </Link>
      <PageHeader eyebrow="Kairos 밖에서 낸 지원도 기록해요. 점수나 초안은 만들지 않아요" title="제출한 지원 추가" />

      {picked ? (
        <Link href={searchHref} className={buttonClass("soft", "sm", "w-fit")}>
          다른 공고 고르기
        </Link>
      ) : (
        <section aria-labelledby="find" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="find" className="m-0 text-[20px] font-bold">
              Kairos에 있는 공고에서 찾기
            </h2>
            <p className="m-0 text-[14px] text-ink-3">마감됐거나 제외한 공고도 찾을 수 있어요.</p>
          </div>
          {pick ? (
            <p role="alert" className="m-0 text-[13px] text-urgent-text">
              고른 공고를 찾지 못했거나 이미 제출로 기록했어요.
            </p>
          ) : null}
          <form action="/history/new" role="search" className="flex flex-wrap gap-2">
            <SearchInput key={q} defaultValue={q} />
            <button type="submit" className={buttonClass("soft", "md")}>
              찾기
            </button>
          </form>
          {found.length ? (
            <ul className="m-0 list-none overflow-hidden rounded-xl border border-line bg-surface p-0">
              {found.map((a) => (
                <li key={a.id} className="border-b border-line last:border-b-0">
                  <Link href={`/history/new?${new URLSearchParams({ q, pick: a.id })}`} className="flex items-center gap-4 px-5 py-4 hover:bg-row-hover md:px-6">
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="text-[15px] leading-[1.45] font-bold break-words">{a.announcement.title}</span>
                      <span className="text-[13px] text-ink-3">
                        {[a.announcement.organization, a.announcement.applyEnd ? `${kstDateString(a.announcement.applyEnd).replaceAll("-", ".")} 마감` : null].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <StatusChip status={a.status} className="flex-none" />
                    <ChevronRight size={18} strokeWidth={2} aria-hidden="true" className="flex-none text-ink-disabled" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : q && !pick ? (
            <p className="m-0 text-[14px] text-ink-3">찾는 공고가 없어요. 아래에서 직접 입력해 주세요.</p>
          ) : null}
        </section>
      )}

      {/* 화면 상태가 보존되므로 고른 공고나 검색어가 바뀌면 폼을 새로 만든다 */}
      <PastSubmissionForm
        key={picked?.id ?? `new:${q}`}
        picked={picked ? { id: picked.id, title: picked.announcement.title, organization: picked.announcement.organization } : null}
        initialTitle={found.length ? "" : q}
        members={members.map(({ id, name, email }) => ({ id, name, email }))}
        meId={me.id}
        today={kstDateString(new Date())}
      />
    </>
  );
}
