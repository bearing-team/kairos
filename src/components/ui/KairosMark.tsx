/** Kairos 마크(열린 고리 + 점). viewBox 48. 고리와 점 색은 따로 준다 */
export function KairosMark({ size, ring, dot, scale = 1 }: { size: number; ring: string; dot: string; scale?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className="flex-none">
      <g transform={scale === 1 ? undefined : `translate(24 24) scale(${scale}) translate(-24 -24)`}>
        <path d="M34.98 24.58A11 11 0 1 1 23.42 13.02" fill="none" stroke={ring} strokeWidth="5" strokeLinecap="round" />
        <circle cx="31.78" cy="16.22" r="3.2" fill={dot} />
      </g>
    </svg>
  );
}
