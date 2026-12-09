import type { ReviewerRow } from "./ReviewPanel";

export type HistoryRound = { number: number; requestedBy: string; when: string; outcome: string; rows: ReviewerRow[] };

const TONE: Record<string, string> = {
  approved: "bg-[var(--status-submitted-bg)] text-[var(--status-submitted-fg)]",
  changes: "bg-[var(--status-review-bg)] text-[var(--status-review-fg)]",
  open: "bg-accent-soft text-accent-text",
};

/** 지난 차수 기록: 세로 타임라인, 차수마다 리뷰어 결과 (마지막 차수는 위 "리뷰" 칸에서 본다) */
export function ReviewHistory({ rounds }: { rounds: HistoryRound[] }) {
  return (
    <section aria-labelledby="review-history" className="flex flex-col gap-3">
      <h2 id="review-history" className="m-0 text-[15px] font-semibold">
        지난 리뷰
      </h2>
      <ol className="m-0 flex list-none flex-col p-0">
        {rounds.map((r, i) => (
          <li key={r.number} className="relative flex gap-3 pb-4 last:pb-0">
            {i < rounds.length - 1 ? <span aria-hidden="true" className="absolute top-5 bottom-0 left-[7px] w-px bg-line" /> : null}
            <span aria-hidden="true" className="mt-1 size-[15px] flex-none rounded-full border-[3px] border-accent bg-surface" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex flex-col">
                <span className="text-[13px] font-semibold">
                  {r.number}차 리뷰 · {r.outcome}
                </span>
                <span className="text-[12px] text-ink-3">
                  {r.requestedBy}님 요청 · {r.when}
                </span>
              </div>
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {r.rows.map((row) => (
                  <li key={row.requestId} className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="min-w-0 truncate text-ink-2">{row.person.name ?? row.person.email ?? "구성원"}</span>
                    <span className={`flex-none rounded-full px-2 py-0.5 font-semibold ${TONE[row.state] ?? "bg-chip text-ink-2"}`}>{row.label}</span>
                  </li>
                ))}
              </ul>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
