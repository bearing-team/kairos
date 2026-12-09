import Link from "next/link";
import { Check, Sparkles } from "lucide-react";
import { TimelineBar } from "@/components/ui/TimelineBar";
import { ScoreRing } from "@/components/ui/ScoreBadge";
import { StatusButton } from "@/components/announcements/StatusButton";
import { buttonClass } from "@/components/ui/Button";
import { panelCard } from "@/components/ui/Panel";
import { timeline } from "@/lib/dday";
import type { AppRow } from "@/server/matches";

/** "이번 주 포커스" 패널의 첫 카드: 가장 잘 맞는 공고 (DESIGN.md FocusCard). 아래 회색 띠에 접수 기간 바 */
export function FocusHeroCard({ r, now, progress }: { r: AppRow; now: Date; progress?: { done: number; total: number } | null }) {
  const a = r.announcement;
  const reasons = (Array.isArray(r.match.reasons) ? (r.match.reasons as string[]) : []).slice(0, 3);
  const detail = `/announcements/${a.id}`;
  const meta = [a.organization, a.supportAmountText].filter(Boolean).join(" · ");

  return (
    <article className={`${panelCard} animate-rise flex-[1.4_1_320px] overflow-hidden`}>
      <div className="flex flex-1 flex-col gap-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <span aria-hidden="true" className="flex size-9 flex-none items-center justify-center rounded-full bg-accent text-white">
            <Sparkles size={17} strokeWidth={2} />
          </span>
          {r.match.score !== null ? <ScoreRing score={r.match.score} /> : null}
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[12px] font-medium text-accent-text">가장 잘 맞는 공고</span>
          <h3 className="m-0 text-[17px] leading-[1.45] font-semibold">
            <Link href={detail} className="hover:underline hover:underline-offset-4">
              {a.title}
            </Link>
          </h3>
          {meta ? <span className="line-clamp-2 text-[13px] text-ink-3">{meta}</span> : null}
        </div>
        {reasons.length ? (
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label="맞는 이유">
            {reasons.map((t) => (
              <li key={t} className="flex min-h-7 items-center gap-1 rounded-full bg-surface-subtle px-2.5 py-0.5 text-[12px] font-medium text-ink-2">
                <Check size={13} strokeWidth={2.4} aria-hidden="true" className="flex-none text-accent" />
                {t}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-auto flex flex-wrap items-center gap-2">
          {r.status === "drafting" ? (
            <Link href={`/applications/${r.id}/draft`} className={buttonClass("ink", "sm")}>
              초안 이어 쓰기
            </Link>
          ) : (
            <StatusButton applicationId={r.id} to="drafting" label="초안 만들기" pendingLabel="시작하는 중" redirectTo={`/applications/${r.id}/draft`} className={buttonClass("ink", "sm")} />
          )}
          {a.url ? (
            <a href={a.url} target="_blank" rel="noreferrer" className={buttonClass("outline", "sm")}>
              공고문 보기
            </a>
          ) : null}
          {progress && progress.total ? (
            <span className="text-[13px] text-ink-2">
              초안 {progress.done}/{progress.total} 채움
            </span>
          ) : null}
        </div>
      </div>
      <div className="border-t border-line-inner bg-surface-subtle px-5 py-3">
        <TimelineBar t={timeline(a.applyStart, a.applyEnd, now)} start={a.applyStart} end={a.applyEnd} />
      </div>
    </article>
  );
}
