import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { StatusChip } from "@/components/ui/StatusChip";
import { preSubmitLine } from "@/lib/applying";
import { ddayLabel, timeline } from "@/lib/dday";
import { STATUS_STYLE } from "@/lib/status";
import type { PreSubmitRow } from "@/server/tracking/applying";
import { shortDate } from "./TrackingRow";

/** 지원 현황 "지원 중" 탭의 한 줄: 공고명·기관·마감·담당 / 진행 줄 / D-day. 초안으로 쓰는 건 초안 화면으로 간다 */
export function ApplyingRow({ a, owner, now }: { a: PreSubmitRow; owner: string | null; now: Date }) {
  const t = timeline(a.announcement.applyStart, a.announcement.applyEnd, now);
  const urgent = t.phase === "open" && t.urgent;
  const line = preSubmitLine(a.status, a.requiredDocs, a.draft);
  const direct = a.status === "applying";
  const dot = STATUS_STYLE[a.status].dot;
  return (
    <li className="border-b border-line last:border-b-0">
      <Link
        href={direct ? `/history/${a.id}` : `/applications/${a.id}/draft`}
        className="group flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-5 transition-colors duration-[120ms] hover:bg-row-hover md:flex-nowrap md:px-6"
      >
        <div className="flex min-w-0 flex-1 basis-[260px] flex-col gap-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusChip status={a.status} className="!h-6 !px-2.5" />
            <span className="inline-flex h-6 items-center rounded-full bg-surface-subtle px-2.5 text-[12px] font-semibold text-ink-2">{direct ? "직접 신청" : "Kairos 초안"}</span>
          </div>
          <span className="min-w-0 text-[16px] leading-[1.45] font-bold break-words">{a.announcement.title}</span>
          <span className="text-[13px] leading-[1.5] break-words text-ink-3">
            {[a.announcement.organization ?? a.announcement.executingOrg, a.announcement.applyEnd ? `${shortDate(a.announcement.applyEnd, now)} 마감` : "마감일 모름", owner ? `담당 ${owner}` : null]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
        <div className="flex w-full min-w-0 flex-col gap-1.5 text-[13px] leading-[1.4] text-ink-2 md:w-56 md:flex-none">
          <span>{line.text}</span>
          {line.ratio !== null ? (
            <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-track">
              <span
                className="block h-full rounded-full"
                style={{
                  width: `${Math.round(line.ratio * 100)}%`,
                  background: dot,
                }}
              />
            </span>
          ) : null}
        </div>
        <span className={`w-16 flex-none text-right text-[15px] font-extrabold tabular-nums max-md:order-first max-md:ml-auto max-md:hidden ${urgent ? "text-urgent-text" : "text-ink"}`}>
          {ddayLabel(t)}
        </span>
        <span className={`text-[13px] font-bold md:hidden ${urgent ? "text-urgent-text" : "text-ink-2"}`}>{ddayLabel(t)}</span>
        <ChevronRight size={18} strokeWidth={2} aria-hidden="true" className="hidden flex-none text-ink-disabled transition-colors group-hover:text-ink-2 md:block" />
      </Link>
    </li>
  );
}
