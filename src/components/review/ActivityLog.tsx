import { formatKstRelative } from "@/lib/format";
import type { ActivityItem, ActivityTone } from "@/lib/activity";

const DOT: Record<ActivityTone, string> = {
  status: "bg-ink-3",
  draft: "bg-[var(--status-drafting-dot)]",
  review: "bg-[var(--status-review-dot)]",
  request: "bg-accent",
};

/** 진행 기록 (전자결재의 결재 이력). 접어 두고, 펼치면 최근 것부터 */
export function ActivityLog({ items, more, now }: { items: ActivityItem[]; more: boolean; now: Date }) {
  if (!items.length) return null;
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-center justify-between text-[15px] font-bold [&::-webkit-details-marker]:hidden">
        <span>
          진행 기록 <span className="text-[13px] font-semibold text-ink-3">{more ? `최근 ${items.length}개` : `${items.length}개`}</span>
        </span>
        <span className="text-[13px] font-semibold text-ink-3 group-open:hidden">펼치기</span>
        <span className="hidden text-[13px] font-semibold text-ink-3 group-open:inline">접기</span>
      </summary>
      <ol className="m-0 mt-3 flex list-none flex-col p-0">
        {items.map((it) => (
          <li key={it.id} className="relative flex gap-3 pb-3 pl-0.5 last:pb-0 [&:not(:last-child)]:before:absolute [&:not(:last-child)]:before:top-4 [&:not(:last-child)]:before:bottom-0 [&:not(:last-child)]:before:left-[5px] [&:not(:last-child)]:before:w-px [&:not(:last-child)]:before:bg-line">
            <span aria-hidden="true" className={`mt-1.5 size-2 flex-none rounded-full ${DOT[it.tone]}`} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[13px] leading-[1.5] text-ink">{it.text}</span>
              <span className="text-[12px] leading-[1.5] text-ink-3">
                {it.who ?? "자동"} · <time dateTime={it.at.toISOString()}>{formatKstRelative(it.at, now)}</time>
              </span>
              {it.note ? <span className="line-clamp-3 text-[12px] leading-[1.5] break-words whitespace-pre-wrap text-ink-2">{it.note}</span> : null}
            </div>
          </li>
        ))}
      </ol>
    </details>
  );
}
