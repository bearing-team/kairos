import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { EventStatusChip } from "@/components/ui/StatusChip";
import { eventDdayLabel } from "@/lib/dday";
import { eventDateLabel, eventFollowUp, nextDeadline, weekday } from "@/lib/events";
import { kstYmd } from "@/lib/kst";
import { EVENT_FIT_STYLE, EVENT_STATUS_STYLE } from "@/lib/status";
import type { EventRowData } from "@/server/events/store";
import { DeadlineText } from "./DeadlineText";

/** 행사 목록 행 (DESIGN.md 5.7): 날짜 블록 / 행사명·주최·장소 / D-day와 신청 마감 / 상태 */
export function EventRow({ e, now }: { e: EventRowData; now: Date }) {
  const start = e.startDate ? kstYmd(e.startDate) : null;
  const dday = eventDdayLabel(e.startDate, e.endDate, now);
  // 신청이 끝났거나 안 가는 행사, 지난 행사는 신청 마감을 재촉하지 않는다
  const showDeadline = (e.status === "pending" || e.status === "going") && dday !== "끝남";
  const followUp = eventFollowUp(e, now);
  return (
    <li className="border-b border-line last:border-b-0">
      <Link
        href={`/events/${e.id}`}
        className="group flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-5 transition-colors duration-[120ms] hover:bg-row-hover md:px-6"
        style={EVENT_STATUS_STYLE[e.status].dimmed ? { opacity: 0.55 } : undefined}
      >
        <span aria-hidden="true" className="flex w-14 flex-none flex-col items-center rounded-lg bg-surface-subtle py-2 text-[12px] leading-[1.3] text-ink-3">
          {start && e.startDate ? (
            <>
              <span className="font-semibold">{start.month}월</span>
              <span className="text-[20px] font-extrabold text-ink">{start.day}</span>
              <span>{weekday(e.startDate)}</span>
            </>
          ) : (
            <span className="py-3 font-semibold">미정</span>
          )}
        </span>
        <div className="flex min-w-0 flex-1 basis-[180px] flex-col gap-1 md:basis-[260px] md:flex-[3]">
          <div className="flex items-start justify-between gap-2">
            <span className="min-w-0 text-[16px] leading-[1.45] font-bold break-words">{e.title}</span>
            <EventStatusChip status={e.status} className="flex-none md:hidden" />
          </div>
          <span className="text-[13px] leading-[1.5] text-ink-3">
            {[e.organizer, e.venue ?? e.region].filter(Boolean).join(" · ") || "주최·장소 정보 없음"}
            {e.attendeeIds.length ? ` · ${e.attendeeIds.length}명 참석` : ""}
          </span>
        </div>
        <div className="flex w-full flex-col gap-1 text-[12px] leading-[1.4] md:w-auto md:min-w-[200px] md:flex-[2]">
          <span className="font-semibold text-ink-2">{[eventDateLabel(e.startDate, e.endDate), dday].filter(Boolean).join(" · ")}</span>
          {showDeadline ? <DeadlineText d={nextDeadline(e.options, now)} going={e.status === "going"} /> : null}
          {e.status === "pending" && e.fitLevel && dday !== "끝남" ? (
            <span className="font-semibold" style={{ color: EVENT_FIT_STYLE[e.fitLevel].fg }}>
              추천 · {EVENT_FIT_STYLE[e.fitLevel].label}
            </span>
          ) : null}
          {followUp === "attendance" ? <span className="font-semibold text-check-fg">다녀왔는지 표시해 주세요</span> : null}
          {followUp === "record" ? <span className="text-ink-3">다녀온 기록 없음</span> : null}
        </div>
        <span className="hidden w-24 flex-none justify-end md:flex">
          <EventStatusChip status={e.status} />
        </span>
        <ChevronRight size={18} strokeWidth={2} aria-hidden="true" className="hidden flex-none text-ink-disabled transition-colors group-hover:text-ink-2 md:block" />
      </Link>
    </li>
  );
}
