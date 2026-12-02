import { PageHeaderSkeleton } from "@/components/layout/PageHeader";
import { TodaySkeleton } from "@/components/home/TodaySection";

const bar = "animate-pulse rounded-full bg-track";

/** 홈 첫 로딩: 헤더 · 히어로 · 보조 카드 · 오늘 할 일 · 리스트 행 모양 (데이터가 와도 화면이 크게 밀리지 않게) */
export function HomeSkeleton() {
  return (
    <>
      <PageHeaderSkeleton />
      <div aria-hidden="true" className="flex flex-wrap gap-5">
        <div className="flex min-h-[320px] min-w-0 flex-[1.5_1_440px] flex-col gap-5 rounded-2xl bg-surface p-8">
          <span className={`${bar} h-4 w-28`} />
          <span className={`${bar} h-8 w-4/5`} />
          <span className={`${bar} h-4 w-1/2`} />
          <span className={`${bar} mt-auto h-1.5 w-full`} />
        </div>
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-5">
          {[0, 1].map((k) => (
            <div key={k} className="flex flex-1 flex-col gap-3 rounded-xl border border-line bg-surface p-6">
              <span className={`${bar} h-4 w-20`} />
              <span className={`${bar} h-5 w-4/5`} />
              <span className={`${bar} h-4 w-1/2`} />
            </div>
          ))}
        </div>
      </div>
      <TodaySkeleton />
      <ListSkeleton />
    </>
  );
}

function ListSkeleton() {
  return (
    <div aria-hidden="true" className="overflow-hidden rounded-xl border border-line bg-surface">
      {[0, 1, 2].map((k) => (
        <div key={k} className="flex items-center gap-4 border-t border-line px-6 py-5 first:border-t-0">
          <span className="h-12 w-12 flex-none animate-pulse rounded-lg bg-track" />
          <span className="flex flex-1 flex-col gap-2">
            <span className={`${bar} h-4 w-3/5`} />
            <span className={`${bar} h-3 w-2/5`} />
          </span>
        </div>
      ))}
    </div>
  );
}
