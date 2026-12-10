import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { KairosMark } from "@/components/ui/KairosMark";

/** 랜딩 본문 폭 (데스크톱 1240 = 본문 1160 + 좌우 40) */
export const CONTAINER = "mx-auto w-full max-w-[1240px] px-5 md:px-10";

/** 호버는 색만, 누를 때 아주 작은 축소 (DESIGN.md 6절). 포커스 링은 바로 보라로 보이게 outline-color는 전환하지 않는다 */
export const PRESS = "transition-[color,background-color,scale] duration-[120ms] ease-brand active:scale-[0.98]";

export const SECTIONS = { how: "how", features: "features", contact: "contact" } as const;

/** 로고. 소개 페이지와 로그인·회원가입 화면이 같이 쓴다 */
export function Brand() {
  return (
    <span className="flex items-center gap-2.5 text-[22px] font-extrabold tracking-[-0.03em] text-landing-ink">
      <KairosMark size={28} ring="var(--landing-ink, #1C1A3A)" dot="var(--landing-point, #6B45F0)" scale={1.6} />
      Kairos
    </span>
  );
}

/** 큰 제목에서 한 군데만 강조 (굵게 + 손으로 그은 듯한 밑줄). 밑줄 크기와 위치는 line으로 정한다 */
export function Underlined({ line, children }: { line: string; children: React.ReactNode }) {
  return (
    <span className="relative inline-block font-bold text-landing-ink">
      {children}
      <svg
        aria-hidden="true"
        viewBox="0 0 200 16"
        preserveAspectRatio="none"
        className={`absolute left-0 w-full text-landing-point-line ${line}`}
      >
        <path d="M2 11 C 55 3, 120 3, 198 9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
    </span>
  );
}

export function StartButton({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/login?mode=signup"
      className={`flex h-[52px] w-full items-center justify-center gap-2.5 rounded-full bg-landing-point pr-[22px] pl-[26px] text-[16px] font-semibold text-white hover:bg-landing-point-hover md:w-auto ${PRESS} ${className}`}
    >
      시작하기
      <ArrowRight size={18} strokeWidth={2.2} aria-hidden="true" />
    </Link>
  );
}
