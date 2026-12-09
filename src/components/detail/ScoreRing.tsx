/**
 * 상세 화면 적합도 링 (120px). 보라 한 색, 85 미만은 옅은 보라 (DESIGN.md 5.3)
 * 숫자가 정보를 전달하고 링은 장식(aria-hidden)
 */
export function ScoreRing({ score }: { score: number }) {
  const p = Math.max(0, Math.min(100, score));
  const color = score >= 85 ? "var(--color-accent)" : score >= 70 ? "var(--color-accent-mid)" : "var(--color-text-disabled)";
  return (
    <div className="relative size-[120px] flex-none">
      <div
        aria-hidden="true"
        className="absolute inset-0 rounded-full"
        style={{
          background: `conic-gradient(${color} 0% ${p}%, var(--color-track) ${p}% 100%)`,
          mask: "radial-gradient(farthest-side, transparent calc(100% - 10px), #000 calc(100% - 9px))",
          WebkitMask: "radial-gradient(farthest-side, transparent calc(100% - 10px), #000 calc(100% - 9px))",
        }}
      />
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[34px] leading-none font-semibold tracking-[-0.03em]">{score}</span>
        <span className="mt-1 text-[12px] font-medium text-ink-3">적합도</span>
      </div>
    </div>
  );
}
