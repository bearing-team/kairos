import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { Newspaper } from "lucide-react";
import { PageHeader, PageHeaderSkeleton } from "@/components/layout/PageHeader";
import { SearchInput } from "@/components/ui/SearchInput";
import { LinkTabs } from "@/components/ui/LinkTabs";
import { EmptyState } from "@/components/ui/EmptyState";
import { AnnouncementRow } from "@/components/announcements/AnnouncementRow";
import { SourcesButton } from "@/components/announcements/SourcesButton";
import { ListNotices } from "@/components/announcements/ListNotices";
import { RememberList } from "@/components/announcements/ListMemory";
import { buttonClass } from "@/components/ui/Button";
import { LIST_STATUS, listAnnouncements, scoreStatus, syncStatus, unsortedQueue, type ListStatus } from "@/server/announcements";
import { SOURCE_LABEL } from "@/server/sources/sync";
import { listHref as href, type ListParams } from "@/lib/announcementList";
import { formatKstRelative } from "@/lib/format";
import { requireUser } from "@/server/session";
import type { AnnouncementSource } from "@/generated/prisma/client";

type SP = ListParams;
const SOURCES: AnnouncementSource[] = ["bizinfo", "kstartup", "board", "newsletter", "manual"];
const STATUS_TABS: [ListStatus, string][] = [["unsorted", "분류 전"], ["interested", "관심"], ["progress", "진행 중"], ["done", "제출·결과"], ["excluded", "제외"]];
const SORTS: ["score" | "deadline" | "recent", string][] = [["score", "적합도순"], ["deadline", "마감 임박순"], ["recent", "최근 등록순"]];
const textLink = "font-semibold text-accent hover:text-accent-hover";

export default function AnnouncementsPage({ searchParams }: { searchParams: Promise<SP> }) {
  return (
    <Suspense fallback={<PageHeaderSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: Promise<SP> }) {
  await connection();
  await requireUser();
  const sp = await searchParams;
  // 뉴스레터의 뉴스·투자·행사 소식은 따로 모아 본다 (기본 목록·분류 대기열에는 없음)
  const news = sp.kind === "news";
  const source = !news && SOURCES.includes(sp.source as AnnouncementSource) ? (sp.source as AnnouncementSource) : undefined;
  // 소식은 점수가 없으니 기본이 최근 등록순
  const defaultSort = news ? "recent" : "score";
  const sort = sp.sort === "recent" || sp.sort === "deadline" || sp.sort === "score" ? sp.sort : defaultSort;
  const from = source === "board" || source === "newsletter" ? sp.from : undefined;
  const status = !news && sp.status && sp.status in LIST_STATUS ? (sp.status as ListStatus) : undefined;
  const includeClosed = sp.closed === "1";
  const q = sp.q?.trim() || undefined;
  const now = new Date();

  const [{ items, total, counts, statusCounts, all, origins, newsCount, page, pages }, sync, score, queue] = await Promise.all([
    listAnnouncements({ q, source, from, status, sort, includeClosed, news, page: Number(sp.page) || 1 }, now),
    syncStatus(now),
    scoreStatus(now),
    status === "unsorted" ? unsortedQueue(now) : Promise.resolve([] as string[]),
  ]);
  const clearHref = href(sp, { q: undefined, page: undefined });

  return (
    <>
      <RememberList href={href(sp)} />
      <PageHeader
        eyebrow={sync.lastSuccessAt ? `${formatKstRelative(sync.lastSuccessAt, now)}에 새 공고를 확인했어요` : sync.none ? "연결된 소스가 없어요" : "아직 공고를 가져온 적이 없어요"}
        title={news ? `뉴스레터 소식 ${total.toLocaleString("ko-KR")}건` : status === "interested" ? `관심 공고 ${total.toLocaleString("ko-KR")}건` : `공고 ${all.toLocaleString("ko-KR")}건`}
        actions={
          <>
            <form action="/announcements" className="w-full md:w-auto">
              {/* 검색해도 보던 필터는 그대로 (페이지만 처음으로) */}
              {(
                [
                  ["source", source],
                  ["from", from],
                  ["status", status],
                  ["sort", sort !== defaultSort ? sort : undefined],
                  ["closed", includeClosed ? "1" : undefined],
                  ["kind", news ? "news" : undefined],
                ] as const
              ).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
              <SearchInput defaultValue={q} placeholder="공고명, 기관, 내용 검색" />
            </form>
            <SourcesButton />
          </>
        }
      />

      <ListNotices sync={sync} score={score} now={now} />

      {news ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface-subtle px-4 py-3 text-[13px] leading-[1.5] text-ink-2">
          <span>뉴스레터의 뉴스·투자·행사 소식이에요. 지원할 공고가 아니라서 점수를 매기지 않고 분류하지 않아요. 행사는 상세에서 행사로 옮길 수 있어요.</span>
          <Link href={href({}, { q })} className={textLink}>
            공고 목록으로
          </Link>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <LinkTabs
            label="소스"
            current={source ?? "all"}
            items={[
              { key: "all", label: `전체 ${all}`, href: href(sp, { source: undefined, from: undefined, page: undefined }) },
              ...SOURCES.map((s) => ({ key: s, label: `${SOURCE_LABEL[s]} ${counts[s] ?? 0}`, href: href(sp, { source: s, from: undefined, page: undefined }) })),
            ]}
          />
          <LinkTabs
            label="상태"
            current={status ?? "all"}
            items={[
              { key: "all", label: "모든 상태", href: href(sp, { status: undefined, page: undefined }) },
              ...STATUS_TABS.map(([k, label]) => ({ key: k, label: `${label} ${statusCounts[k]}`, href: href(sp, { status: k, page: undefined }) })),
            ]}
          />
        </div>
      )}

      {source && origins.length ? (
        <nav aria-label={`${SOURCE_LABEL[source]} 가져온 곳`} className="-mt-3 flex flex-wrap items-center gap-2">
          {[{ id: "", name: `모든 ${SOURCE_LABEL[source]}`, count: counts[source] ?? 0 }, ...origins].map((o) => {
            const active = (from ?? "") === o.id;
            return (
              <Link
                key={o.id || "all"}
                href={href(sp, { from: o.id || undefined, page: undefined })}
                aria-current={active ? "page" : undefined}
                className={[
                  "flex h-8 max-w-[18rem] items-center gap-1.5 rounded-full border px-3.5 text-[13px] whitespace-nowrap transition-colors",
                  active ? "border-transparent bg-accent-soft font-semibold text-accent" : "border-line bg-surface font-medium text-ink-2 hover:text-ink",
                ].join(" ")}
              >
                <span className="truncate">{o.name}</span>
                <span className={active ? "text-accent" : "text-ink-3"}>{o.count}</span>
              </Link>
            );
          })}
        </nav>
      ) : null}

      <div className="-mt-4 flex flex-wrap items-center justify-between gap-3 text-[13px] font-semibold">
        <nav aria-label="정렬" className="flex items-center gap-3">
          {SORTS.filter(([k]) => !news || k !== "score").map(([k, label]) => (
            <Link
              key={k}
              href={href(sp, { sort: k === defaultSort ? undefined : k, page: undefined })}
              aria-current={sort === k ? "true" : undefined}
              className={sort === k ? "text-ink" : "text-ink-3 hover:text-ink-2"}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-4">
          {!news && newsCount ? (
            <Link href={href({}, { kind: "news", q, closed: includeClosed ? "1" : undefined })} className="inline-flex items-center gap-1.5 text-ink-2 hover:text-ink">
              <Newspaper size={14} strokeWidth={2.2} aria-hidden="true" />
              뉴스레터 소식 {newsCount}건
            </Link>
          ) : null}
          <Link href={href(sp, { closed: includeClosed ? undefined : "1", page: undefined })} className="text-accent hover:text-accent-hover">
            {includeClosed ? "마감 공고 숨기기" : "마감 공고도 보기"}
          </Link>
        </div>
      </div>

      {status === "unsorted" && queue.length ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-surface px-6 py-5">
          <div className="flex flex-col gap-1">
            <span className="text-[16px] font-bold">분류 전 공고 {queue.length}건</span>
            <span className="text-[13px] leading-[1.5] text-ink-3">
              적합도 높은 순으로 하나씩 열어 보고 관심 / 관심 없음을 골라요. 고르면 다음 공고로 넘어가요.
              <span className="hidden md:inline"> 키보드 I·X·S로도 돼요.</span>
            </span>
          </div>
          <Link href={`/announcements/${queue[0]}`} className={buttonClass("primary", "md")}>
            분류 시작
          </Link>
        </div>
      ) : null}

      {items.length === 0 ? (
        q ? (
          <EmptyState
            title={`"${q}"에 맞는 ${news ? "소식" : "공고"}이 없어요`}
            description={includeClosed ? "다른 단어로 찾아보거나 필터를 바꿔 보세요." : "다른 단어로 찾아보거나, 마감된 공고까지 찾아보세요."}
            action={
              <div className="flex flex-wrap gap-2">
                {includeClosed ? null : (
                  <Link href={href(sp, { closed: "1", page: undefined })} className={buttonClass("soft", "sm")}>
                    마감 공고까지 찾기
                  </Link>
                )}
                <Link href={clearHref} className={buttonClass("soft", "sm")}>
                  검색 지우기
                </Link>
              </div>
            }
          />
        ) : news ? (
          <EmptyState title="소식이 없어요" description="뉴스레터를 가져오면 뉴스·투자 소식이 여기 모여요." />
        ) : status === "unsorted" ? (
          <EmptyState title="분류할 공고가 없어요" description="새로 들어온 공고를 모두 관심 / 관심 없음으로 나눴어요." />
        ) : status === "interested" ? (
          <EmptyState title="아직 관심 공고가 없어요" description="분류 전 탭에서 분류 시작을 눌러 공고를 하나씩 보고 관심을 골라 주세요." />
        ) : filtered(source, status, includeClosed) ? (
          <EmptyState
            title="이 조건에 맞는 공고가 없어요"
            description="소스나 상태를 바꿔 보세요."
            action={
              <Link href="/announcements" className={buttonClass("soft", "sm")}>
                필터 지우기
              </Link>
            }
          />
        ) : (
          <EmptyState
            title="아직 가져온 공고가 없어요"
            description="공고 관리하기에서 기업마당·K-Startup을 가져오거나 기관 게시판을 연결해 주세요."
            action={
              <Link href="/announcements/sources" className={buttonClass("primary", "sm")}>
                공고 관리하기
              </Link>
            }
          />
        )
      ) : (
        <section aria-label={news ? "소식 목록" : "공고 목록"} className="overflow-hidden rounded-xl border border-line bg-surface">
          <ul className="m-0 list-none p-0">
            {items.map((a) => (
              <AnnouncementRow key={a.id} now={now} r={a} />
            ))}
          </ul>
        </section>
      )}

      {pages > 1 ? (
        <nav aria-label="페이지" className="flex items-center justify-center gap-4 text-[14px] font-semibold">
          {page > 1 ? (
            <Link href={href(sp, { page: page - 1 > 1 ? String(page - 1) : undefined })} className="text-accent">
              이전
            </Link>
          ) : null}
          <span className="text-ink-3">
            {page} / {pages} · {total.toLocaleString("ko-KR")}건
          </span>
          {page < pages ? (
            <Link href={href(sp, { page: String(page + 1) })} className="text-accent">
              다음
            </Link>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}

function filtered(source: string | undefined, status: string | undefined, includeClosed: boolean) {
  return !!(source || status || includeClosed);
}
