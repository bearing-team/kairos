import type { ScoreStatus } from "@/generated/prisma/enums";

/** 적합도 링 색: 85+ 포인트, 70–84 옅은 포인트, 그 아래 흐림 */
export function scoreTone(score: number) {
  return score >= 85
    ? { ring: "var(--color-accent)", fg: "var(--color-text)" }
    : score >= 70
      ? { ring: "var(--color-accent-mid)", fg: "var(--color-text)" }
      : { ring: "var(--color-text-disabled)", fg: "var(--color-text-tertiary)" };
}

const PENDING_LABEL: Partial<Record<ScoreStatus, string>> = {
  pending: "점수 대기",
  running: "점수 매기는 중",
  failed: "점수를 못 매겼어요",
};

/** 점수만큼 채운 원 링 (숫자는 가운데) */
export function ScoreRing({ score, size = 44 }: { score: number; size?: number }) {
  const t = scoreTone(score);
  const stroke = size >= 44 ? 4 : 3.5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, score));
  return (
    <span className="relative flex flex-none items-center justify-center" style={{ width: size, height: size }} aria-label={`적합도 ${score}`} role="img">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-track)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={t.ring}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(c * v) / 100} ${c}`}
        />
      </svg>
      <span aria-hidden="true" className="absolute text-[13px] font-semibold tabular-nums" style={{ color: t.fg, fontSize: size >= 44 ? 13 : 12 }}>
        {score}
      </span>
    </span>
  );
}

/** 리스트 적합도 (DESIGN.md ScoreBadge). 하드필터 탈락이면 숫자 없이 빈 링 */
export function ScoreBadge({ score, status, size = 44 }: { score: number | null; status: ScoreStatus | null; size?: number }) {
  if (score !== null) return <ScoreRing score={score} size={size} />;
  const label = status ? PENDING_LABEL[status] : undefined;
  const empty = "flex flex-none items-center justify-center rounded-full border-[3.5px] border-track";
  if (!label) return <span aria-hidden="true" className={empty} style={{ width: size, height: size }} />;
  return (
    <span
      title={label}
      aria-label={label}
      className={`${empty} text-[13px] font-semibold text-ink-3 ${status === "running" ? "animate-pulse" : ""}`}
      style={{ width: size, height: size }}
    >
      –
    </span>
  );
}
