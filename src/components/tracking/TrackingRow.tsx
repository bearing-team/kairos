import Link from "next/link";
import { AlertCircle, ChevronRight } from "lucide-react";
import { StatusChip } from "@/components/ui/StatusChip";
import { weekday } from "@/lib/events";
import { kstDateString, kstYmd } from "@/lib/kst";
import { needsAttention, scheduleText, trackDday, trackNodes, type ScheduleItem } from "@/lib/tracking";
import type { TrackingRowData } from "@/server/tracking/store";
import { StepTrack } from "./StepTrack";

/** "12.08(화)", 올해가 아니면 "2025.04.10(목)" */
export function shortDate(d: Date, now = new Date()) {
  const { year, month, day } = kstYmd(d);
  const md = `${String(month).padStart(2, "0")}.${String(day).padStart(2, "0")}(${weekday(d)})`;
  return year === kstYmd(now).year ? md : `${year}.${md}`;
}

/** 다음 일정 한 줄. 확인할 것과 7일 이내 일정은 주황 */
export function NextSchedule({ item }: { item: ScheduleItem | undefined }) {
  if (!item) return null;
  if (item.type !== "date" || !item.date || item.daysLeft === null) {
    return <span className={`font-semibold ${needsAttention(item) ? "text-urgent-text" : item.type === "unknown" ? "text-check-fg" : "text-ink-2"}`}>{scheduleText(item)}</span>;
  }
  return (
    <span className={`font-semibold ${item.urgent ? "text-urgent-text" : "text-ink-2"}`}>
      {[`${shortDate(item.date)}${item.time ? ` ${item.time}` : ""}`, item.label, trackDday(item.daysLeft)].join(" · ")}
    </span>
  );
}

/** 지원 현황 목록 행: 공고명·기관·제출일 / 단계 줄과 다음 일정 / 상태 */
export function TrackingRow({ a }: { a: TrackingRowData }) {
  const next = a.schedule[0];
  return (
    <li className="border-b border-line last:border-b-0">
      <Link href={`/history/${a.id}`} className="group flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-5 transition-colors duration-[120ms] hover:bg-row-hover md:px-6">
        <div className="flex min-w-0 flex-1 basis-[260px] flex-col gap-1 md:flex-[2]">
          <div className="flex items-start justify-between gap-2">
            <span className="min-w-0 text-[16px] leading-[1.45] font-bold break-words">{a.announcement.title}</span>
            <StatusChip status={a.status} className="flex-none md:hidden" />
          </div>
          <span className="text-[13px] leading-[1.5] break-words text-ink-3">
            {[a.announcement.organization ?? a.announcement.executingOrg, a.submittedAt ? `${kstDateString(a.submittedAt).replaceAll("-", ".")} 제출` : "제출일 확인 필요", a.fileCount ? `파일 ${a.fileCount}개` : null, a.noticeCount ? `결과 안내문 ${a.noticeCount}개` : null].filter(Boolean).join(" · ")}
          </span>
          {a.status === "result_pass" && a.awardText ? <span className="line-clamp-1 text-[13px] leading-[1.5] font-semibold break-all text-ink-2">{a.awardText}</span> : null}
        </div>
        <div className="flex w-full min-w-0 flex-col gap-1.5 text-[12px] leading-[1.4] md:w-auto md:flex-[2] md:basis-[280px]">
          <StepTrack nodes={trackNodes(a)} urgent={!!next && (next.urgent || needsAttention(next))} />
          {next ? (
            <NextSchedule item={next} />
          ) : a.status === "result_pass" ? (
            // 협약을 끝낸 건지 안 챙긴 건지 구분되게
            <span className="text-ink-3">{a.steps.some((s) => s.kind === "agreement") ? "남은 일정 없음" : "협약 일정을 넣지 않았어요"}</span>
          ) : null}
        </div>
        <span className="hidden w-24 flex-none justify-end md:flex">
          <StatusChip status={a.status} />
        </span>
        <ChevronRight size={18} strokeWidth={2} aria-hidden="true" className="hidden flex-none text-ink-disabled transition-colors group-hover:text-ink-2 md:block" />
      </Link>
    </li>
  );
}

/** "챙길 일정" 한 줄 */
export function DueRow({ a, item, attendees }: { a: TrackingRowData; item: ScheduleItem; attendees: string[] }) {
  const attention = needsAttention(item);
  const d = item.date && !attention ? kstYmd(item.date) : null;
  return (
    <li className="border-b border-line last:border-b-0">
      <Link href={`/history/${a.id}`} className="group flex items-center gap-4 px-5 py-4 transition-colors duration-[120ms] hover:bg-row-hover md:gap-5 md:px-6">
        {d && item.date ? (
          <span className="flex w-14 flex-none flex-col items-center rounded-lg bg-surface-subtle py-2 text-[12px] leading-[1.3] text-ink-3">
            <span className="font-semibold">{d.month}월</span>
            <span className="text-[20px] font-extrabold text-ink">{d.day}</span>
            <span>{weekday(item.date)}</span>
          </span>
        ) : (
          <span aria-hidden="true" className="flex size-14 flex-none items-center justify-center rounded-lg bg-[var(--status-review-bg)] text-urgent-text">
            <AlertCircle size={22} strokeWidth={2} />
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-[15px] leading-[1.45] font-bold break-words">{scheduleText(item)}</span>
          <span className="text-[13px] leading-[1.5] break-words text-ink-3">
            {[a.announcement.title, attention ? null : item.time, attention ? null : item.place, attendees.length ? `${attendees.join(", ")} 참석` : null].filter(Boolean).join(" · ")}
          </span>
        </span>
        {item.daysLeft !== null && !attention ? <span className={`flex-none text-[13px] font-bold ${item.urgent ? "text-urgent-text" : "text-ink-2"}`}>{trackDday(item.daysLeft)}</span> : null}
        <ChevronRight size={18} strokeWidth={2} aria-hidden="true" className="hidden flex-none text-ink-disabled transition-colors group-hover:text-ink-2 md:block" />
      </Link>
    </li>
  );
}

/** "날짜를 모르는 일정" 한 줄: 지원 하나에 문구만 있거나 아무것도 모르는 일정을 모아서. D-day는 없다 */
export function UndatedRow({ a, items }: { a: TrackingRowData; items: ScheduleItem[] }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <Link href={`/history/${a.id}`} className="group flex items-center gap-4 px-5 py-3.5 transition-colors duration-[120ms] hover:bg-row-hover md:px-6">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[14px] leading-[1.5] font-bold break-words">{a.announcement.title}</span>
          <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-[13px] leading-[1.5]">
            {items.map((i) => (
              <span key={i.key} className={i.type === "unknown" ? "font-semibold text-check-fg" : "text-ink-2"}>
                {scheduleText(i)}
              </span>
            ))}
          </span>
        </span>
        <ChevronRight size={18} strokeWidth={2} aria-hidden="true" className="hidden flex-none text-ink-disabled transition-colors group-hover:text-ink-2 md:block" />
      </Link>
    </li>
  );
}
