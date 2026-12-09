import Link from "next/link";
import { ChevronRight, Newspaper } from "lucide-react";
import { TimelineBar } from "@/components/ui/TimelineBar";
import { ScoreBadge } from "@/components/ui/ScoreBadge";
import { StatusChip } from "@/components/ui/StatusChip";
import { timeline } from "@/lib/dday";
import { STATUS_STYLE } from "@/lib/status";
import { SOURCE_LABEL } from "@/lib/sources";
import { isNewsItem } from "@/lib/announcementList";
import type { AppRow } from "@/server/matches";

export function rowMeta(r: AppRow) {
  const a = r.announcement;
  if (r.status === "excluded") return r.excludedReason ?? r.match.excludeReason ?? "제외됨";
  const parts = [
    r.status === "new" && r.match.eligibility === "ineligible" ? "제외 후보 (자격 미달 가능성)" : null,
    a.organization,
    a.executingOrg !== a.organization ? a.executingOrg : null,
    a.supportAmountText,
    a.regionLimit ? `${a.regionLimit} 한정` : null,
  ].filter(Boolean);
  // 뉴스레터 항목은 기관 대신 분류(지원사업·행사·뉴스·투자)라도 보여 준다
  return parts.join(" · ") || (a.source === "newsletter" ? a.category : null) || "기관 정보 없음";
}

/**
 * 리스트 행 (DESIGN.md AnnouncementRow): 점수 배지 / 공고명+메타 / 타임라인 / 상태 칩 / chevron.
 * 모바일은 배지+제목 한 줄(칩은 제목 옆), 아래에 타임라인 전체 폭
 */
export function AnnouncementRow({ r, now }: { r: AppRow; now: Date }) {
  const a = r.announcement;
  const t = timeline(a.applyStart, a.applyEnd, now);
  const dimmed = STATUS_STYLE[r.status].dimmed;
  const alsoIn = a._count.duplicates;
  // 뉴스·투자 소식: 점수·분류 대상이 아니라 배지·상태 칩 대신 소식 표시만
  const news = isNewsItem(a);
  return (
    <li className="border-b border-line-inner last:border-b-0">
      <Link
        href={`/announcements/${a.id}`}
        className="group flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 transition-colors duration-[120ms] hover:bg-row-hover md:px-5"
        style={dimmed ? { opacity: 0.55 } : undefined}
      >
        {news ? (
          <span aria-label="소식" className="flex size-11 flex-none items-center justify-center rounded-full bg-surface-subtle text-ink-3">
            <Newspaper size={18} strokeWidth={2} aria-hidden="true" />
          </span>
        ) : (
          <ScoreBadge score={r.match.score} status={r.status === "excluded" ? null : r.match.scoreStatus} />
        )}
        <div className="flex min-w-0 flex-1 basis-[180px] flex-col gap-1 md:basis-[260px] md:flex-[3]">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[15px] leading-[1.45] font-semibold">{a.title}</span>
            {news ? null : <StatusChip status={r.status} className="flex-none md:hidden" />}
          </div>
          <span className="text-[13px] leading-[1.5] text-ink-3">
            {rowMeta(r)}
            <span> · {SOURCE_LABEL[a.source]}{alsoIn ? ` 외 ${alsoIn}곳` : ""}</span>
          </span>
        </div>
        <div className="w-full md:w-auto md:min-w-[200px] md:flex-[2]">
          {a.source === "newsletter" && !a.applyEnd ? (
            // 뉴스·투자 소식: 접수 기간이 없으니 바 대신 게시일만
            <span className="text-[12px] leading-[1.4] font-semibold text-ink-3">{a.applyPeriodText ?? a.category ?? "소식"}</span>
          ) : (
            <TimelineBar t={t} start={a.applyStart} end={a.applyEnd} muted={dimmed} />
          )}
        </div>
        <span className="hidden w-20 flex-none justify-end md:flex">{news ? null : <StatusChip status={r.status} />}</span>
        <ChevronRight
          size={18}
          strokeWidth={2}
          aria-hidden="true"
          className="hidden flex-none text-ink-disabled transition-colors group-hover:text-ink-2 md:block"
        />
      </Link>
    </li>
  );
}
