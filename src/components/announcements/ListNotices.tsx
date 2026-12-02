import Link from "next/link";
import { AlertCircle, Clock } from "lucide-react";
import { failingLine, STALE_HOURS, type SourceHealth } from "@/lib/announcementList";
import { formatKstRelative } from "@/lib/format";
import { RetryScoresButton } from "@/components/announcements/RetryScoresButton";

const alert = "flex flex-col gap-1.5 rounded-lg px-4 py-3 text-[13px] leading-[1.5] md:flex-row md:items-center md:justify-between md:gap-4";
const linkCls = "flex-none font-semibold text-accent hover:text-accent-hover";

/**
 * 목록 위 알림: 아무 문제 없으면 아무것도 그리지 않는다.
 * - 소싱: 마지막 실행이 실패한 소스, 켜 둔 소스가 STALE_HOURS 넘게 성공하지 못함
 * - 점수: 못 매긴 공고(워커가 다시 하지 않음), 키가 없어 쌓인 대기
 */
export function ListNotices({ sync, score, now }: { sync: SourceHealth; score: { failed: number; pending: number; llm: boolean; lastError: string | null }; now: Date }) {
  const failing = failingLine(sync.failing);
  const keyProblem = sync.failing.some((f) => /API_KEY|키/.test(f.error));
  const stale = sync.stale && !failing;
  const noKeyBacklog = !score.llm && score.pending > 0;
  if (!failing && !stale && !score.failed && !noKeyBacklog) return null;

  return (
    <div className="flex flex-col gap-2">
      {failing ? (
        <div role="alert" className={`${alert} bg-[var(--status-review-bg)] text-urgent-text`}>
          <span className="flex items-start gap-2">
            <AlertCircle size={16} strokeWidth={2} aria-hidden="true" className="mt-0.5 flex-none" />
            {failing}
          </span>
          <span className="flex gap-4 pl-6 md:pl-0">
            {keyProblem ? (
              <Link href="/company?tab=keys" className={linkCls}>
                연결 키 확인
              </Link>
            ) : null}
            <Link href="/announcements/sources" className={linkCls}>
              공고 관리하기
            </Link>
          </span>
        </div>
      ) : null}
      {stale ? (
        <div role="alert" className={`${alert} bg-[var(--status-review-bg)] text-urgent-text`}>
          <span className="flex items-start gap-2">
            <Clock size={16} strokeWidth={2} aria-hidden="true" className="mt-0.5 flex-none" />
            {sync.lastSuccessAt
              ? `${formatKstRelative(sync.lastSuccessAt, now)} 뒤로 새 공고를 확인하지 못했어요. 매일 아침 가져오는 작업이 멈췄을 수 있어요`
              : `${STALE_HOURS}시간 넘게 새 공고를 확인하지 못했어요`}
          </span>
          <Link href="/announcements/sources" className={`${linkCls} pl-6 md:pl-0`}>
            지금 가져오기
          </Link>
        </div>
      ) : null}
      {score.failed ? (
        <div role="alert" className={`${alert} bg-surface-subtle text-ink-2`}>
          <span className="flex items-start gap-2">
            <AlertCircle size={16} strokeWidth={2} aria-hidden="true" className="mt-0.5 flex-none text-urgent" />
            점수를 매기지 못한 공고가 {score.failed}건 있어요{score.lastError ? ` · ${score.lastError}` : ". 적합도순에서 맨 아래로 밀려 있어요"}
          </span>
          <span className="flex flex-wrap gap-4 pl-6 md:pl-0">
            {score.lastError && /API_KEY|키/.test(score.lastError) ? (
              <Link href="/company?tab=keys" className={linkCls}>
                연결 키 확인
              </Link>
            ) : null}
            {score.llm ? <RetryScoresButton /> : null}
          </span>
        </div>
      ) : null}
      {noKeyBacklog ? (
        <div role="status" className={`${alert} bg-surface-subtle text-ink-2`}>
          <span className="flex items-start gap-2">
            <Clock size={16} strokeWidth={2} aria-hidden="true" className="mt-0.5 flex-none text-ink-3" />
            점수를 기다리는 공고가 {score.pending}건 있어요. ANTHROPIC_API_KEY를 넣으면 매겨요
          </span>
          <Link href="/company?tab=keys" className={`${linkCls} pl-6 md:pl-0`}>
            연결 키 넣기
          </Link>
        </div>
      ) : null}
    </div>
  );
}
