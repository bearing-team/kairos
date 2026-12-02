import Link from "next/link";
import type { YearSummary } from "@/lib/tracking";

const COLUMNS = [
  ["submitted", "제출"],
  ["waiting", "결과 대기"],
  ["pass", "선정"],
  ["fail", "미선정"],
  ["withdrawn", "취소·포기"],
] as const;

/**
 * 연도별 지원 건수. 연도를 누르면 그해 제출만 남긴다(다시 누르면 전체).
 * 비율·차트는 넣지 않는다 (건수가 적은 동안, DESIGN 5.8)
 */
export function YearTable({ years, current, href }: { years: YearSummary[]; current: number | null; href: (year: number | null) => string }) {
  if (!years.length) return null;
  const total = COLUMNS.reduce((acc, [k]) => ({ ...acc, [k]: years.reduce((n, y) => n + y[k], 0) }), {} as Record<(typeof COLUMNS)[number][0], number>);
  const cell = "px-2 py-3 tabular-nums first:pl-5 last:pr-5 md:px-3 md:first:pl-6 md:last:pr-6";
  return (
    <section aria-labelledby="years" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="years" className="m-0 text-[20px] font-bold">
          연도별 지원
        </h2>
        {current !== null ? (
          <Link href={href(null)} className="text-[13px] font-semibold text-accent hover:text-accent-hover">
            모든 연도 보기
          </Link>
        ) : (
          <span className="text-[13px] text-ink-3">연도를 누르면 그해 제출한 지원만 봐요</span>
        )}
      </div>
      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full border-collapse text-[13px] leading-[1.4] md:text-[14px]">
          <thead>
            <tr className="border-b border-line text-[12px] text-ink-3">
              <th scope="col" className={`${cell} text-left font-semibold`}>
                제출한 해
              </th>
              {COLUMNS.map(([k, label]) => (
                <th key={k} scope="col" className={`${cell} text-right font-semibold whitespace-nowrap`}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {years.map((y) => {
              const active = y.year === current;
              return (
                <tr key={y.year} aria-current={active ? "true" : undefined} className={`border-b border-line last:border-b-0 ${active ? "bg-accent-soft" : ""}`}>
                  <th scope="row" className={`${cell} text-left`}>
                    <Link href={href(active ? null : y.year)} className={`font-bold whitespace-nowrap hover:text-accent ${active ? "text-accent" : ""}`}>
                      {y.year}년
                    </Link>
                  </th>
                  {COLUMNS.map(([k]) => (
                    <td key={k} className={`${cell} text-right ${k === "submitted" ? "font-bold" : y[k] ? "font-semibold" : "text-ink-3"}`}>
                      {y[k]}
                    </td>
                  ))}
                </tr>
              );
            })}
            {years.length > 1 ? (
              <tr className="bg-surface-subtle">
                <th scope="row" className={`${cell} text-left font-semibold text-ink-2`}>
                  합계
                </th>
                {COLUMNS.map(([k]) => (
                  <td key={k} className={`${cell} text-right font-semibold text-ink-2`}>
                    {total[k]}
                  </td>
                ))}
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}
