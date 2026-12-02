import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader, PageHeaderSkeleton } from "@/components/layout/PageHeader";
import { buttonClass } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { SearchInput } from "@/components/ui/SearchInput";
import { StatusChip } from "@/components/ui/StatusChip";
import { kstDateString } from "@/lib/kst";
import { requireUser } from "@/server/session";
import { listLessons } from "@/server/tracking/store";

export const metadata = { title: "피드백과 회고 · Kairos" };

type SP = Promise<{ q?: string }>;

export default function LessonsPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<PageHeaderSkeleton />}>
      <Lessons searchParams={searchParams} />
    </Suspense>
  );
}

const dots = (d: Date) => kstDateString(d).replaceAll("-", ".");

/**
 * 결과가 나온 지원의 심사 피드백·우리 회고를 모아 사람이 읽는다.
 * 초안·점수 프롬프트에는 넣지 않는다 (회고를 초안에 넣을지는 APPLICATION-TRACKING 8절 조건을 본 뒤)
 */
async function Lessons({ searchParams }: { searchParams: SP }) {
  const me = await requireUser();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const lessons = await listLessons(me, q);

  return (
    <>
      <Link href="/history" className="-mb-4 inline-flex w-fit items-center gap-1.5 text-[14px] font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
        지원 현황
      </Link>
      <PageHeader eyebrow="다음 지원서를 쓸 때 참고하세요. AI 초안에는 넣지 않아요" title="지난 지원의 피드백과 회고" />

      <form action="/history/lessons" role="search" className="w-full md:w-auto">
        <SearchInput key={q} defaultValue={q} label="피드백과 회고 검색" />
      </form>

      {lessons.length ? (
        <ul className="m-0 flex list-none flex-col gap-4 p-0">
          {lessons.map((a) => (
            <li key={a.id} className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 md:p-6">
              <div className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
                  <StatusChip status={a.status} />
                  {[a.announcement.organization ?? a.announcement.executingOrg, a.resultAt ? `${dots(a.resultAt)} 결과` : a.submittedAt ? `${dots(a.submittedAt)} 제출` : null].filter(Boolean).join(" · ")}
                </div>
                <Link href={`/history/${a.id}`} className="w-fit max-w-full text-[17px] leading-[1.45] font-bold break-words hover:text-accent">
                  {a.announcement.title}
                </Link>
              </div>
              <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-[96px_1fr] sm:gap-y-3">
                {(
                  [
                    ["심사 피드백", a.resultNote],
                    ["우리 회고", a.lessonNote],
                  ] as const
                )
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-[13px] font-semibold text-ink-3">{k}</dt>
                      <dd className="m-0 mb-2 text-[14px] leading-[1.7] break-words whitespace-pre-line last:mb-0 sm:mb-0">{v}</dd>
                    </div>
                  ))}
              </dl>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          title={q ? "찾는 피드백이 없어요" : "아직 적어 둔 피드백이나 회고가 없어요"}
          description={q ? "공고명이나 기관 이름으로 찾아요." : "결과가 나온 지원에서 ‘결과와 회고’를 적으면 여기에 모여요."}
          action={
            <Link href={q ? "/history/lessons" : "/history?tab=all"} className={buttonClass("soft", "md")}>
              {q ? "모두 보기" : "지원 고르기"}
            </Link>
          }
        />
      )}
    </>
  );
}
