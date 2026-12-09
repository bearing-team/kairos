import Link from "next/link";
import { Avatar } from "@/components/ui/Avatar";
import { StatusButton } from "@/components/announcements/StatusButton";
import { buttonClass } from "@/components/ui/Button";
import { ddayLabel, timeline } from "@/lib/dday";
import { kstYmd } from "@/lib/kst";
import { STATUS_STYLE } from "@/lib/status";
import { panelCard } from "@/components/ui/Panel";
import { ScoreRing } from "@/components/ui/ScoreBadge";
import { AlarmClock, Sparkle } from "lucide-react";
import type { AppRow } from "@/server/matches";

const card = `${panelCard} animate-rise flex-[1_1_240px] gap-4 p-5`;

/** "마감 임박": 진행 중(초안·리뷰·지원 중) 중 D-day가 가장 가까운 것. turn은 리뷰 중일 때 누구 차례인지. 누르면 초안 화면(지원 중은 지원 준비 화면) */
export function UrgentCard({
  r,
  now,
  turn,
  progress,
}: {
  r: AppRow;
  now: Date;
  turn: { line: string; people: { id: string; name: string | null; email: string | null }[] } | null;
  progress: { done: number; total: number } | null;
}) {
  const a = r.announcement;
  const t = timeline(a.applyStart, a.applyEnd, now);
  const person = turn?.people[0];
  const direct = r.status === "applying";
  const href = direct ? `/history/${r.id}` : `/applications/${r.id}/draft`;
  const line = direct ? "신청 사이트에서 직접 쓰는 중" : (turn?.line ?? (progress && progress.total ? `초안 ${progress.done}/${progress.total} 채움` : "초안을 쓰고 있어요"));
  return (
    <article className={card}>
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-[13px] font-semibold text-urgent-text">
          <span aria-hidden="true" className="flex size-9 items-center justify-center rounded-full border border-line text-urgent">
            <AlarmClock size={17} strokeWidth={2} />
          </span>
          마감 임박
        </span>
        <span className="flex h-7 items-center rounded-full px-3 text-[12px] font-bold text-urgent-text" style={{ background: "var(--status-review-bg)" }}>
          {ddayLabel(t)}
        </span>
      </div>
      <div className="flex flex-col gap-1">
        <Link href={href} className="line-clamp-3 text-[16px] leading-[1.45] font-semibold hover:underline hover:underline-offset-4">
          {a.title}
        </Link>
        <span className="text-[13px] text-ink-3">{[a.organization, STATUS_STYLE[r.status].label].filter(Boolean).join(" · ")}</span>
      </div>
      <div className="mt-auto flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {person ? <Avatar name={person.name} email={person.email} /> : null}
          <span className="text-[13px] leading-[1.5] text-ink-2">{line}</span>
        </div>
        <Link href={href} className={buttonClass("soft", "sm", "flex-none")} aria-label={`${a.title} ${direct ? "지원 준비 보기" : "초안 열기"}`}>
          {direct ? "지원 준비 보기" : r.status === "review" ? "리뷰 보기" : "초안 열기"}
        </Link>
      </div>
    </article>
  );
}

/** "새로 맞는 공고": 지난 24시간 안에 들어온 새 공고 중 최고 점수 */
export function NewMatchCard({ r, now }: { r: AppRow; now: Date }) {
  const a = r.announcement;
  const t = timeline(a.applyStart, a.applyEnd, now);
  const when =
    t.phase === "upcoming" && a.applyStart
      ? `${String(kstYmd(a.applyStart).month).padStart(2, "0")}.${String(kstYmd(a.applyStart).day).padStart(2, "0")} 접수 시작`
      : ddayLabel(t);
  return (
    <article className={card}>
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-[13px] font-semibold text-ink-2">
          <span aria-hidden="true" className="flex size-9 items-center justify-center rounded-full border border-line text-accent">
            <Sparkle size={17} strokeWidth={2} />
          </span>
          새로 맞는 공고
        </span>
        {r.match.score !== null ? <ScoreRing score={r.match.score} size={40} /> : null}
      </div>
      <div className="flex flex-col gap-1">
        <Link href={`/announcements/${a.id}`} className="line-clamp-3 text-[16px] leading-[1.45] font-semibold hover:underline hover:underline-offset-4">
          {a.title}
        </Link>
        <span className="text-[13px] text-ink-3">{[a.organization, when].filter(Boolean).join(" · ")}</span>
      </div>
      <div className="mt-auto flex items-center justify-between gap-3">
        <span />
        <StatusButton
          applicationId={r.id}
          to="drafting"
          label="초안 만들기"
          pendingLabel="시작하는 중"
          redirectTo={`/applications/${r.id}/draft`}
          className={buttonClass("soft", "sm")}
        />
      </div>
    </article>
  );
}
