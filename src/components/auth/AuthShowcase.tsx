import { FitCard, NoticeCard } from "@/components/landing/FlowDiagram";
import { Underlined } from "@/components/landing/ui";
import { AUTH_COPY, type AuthMode } from "./copy";

/** 넓은 화면(1200 이상)에서 폼 왼쪽에 두는 소개. 카드 속 공고·점수는 소개 페이지와 같은 예시다 */
export function AuthShowcase({ mode }: { mode: AuthMode }) {
  const { before, strong, after, lead } = AUTH_COPY[mode];
  return (
    <div className="hidden animate-rise flex-col gap-6 xl:flex xl:flex-[1_1_520px]">
      <p className="m-0 text-[52px] leading-[1.2] font-medium tracking-[-0.045em] text-landing-title">
        {before}
        <br />
        <Underlined line="-bottom-1 h-3">{strong}</Underlined>
        {after}
      </p>
      <p className="m-0 max-w-[440px] text-balance text-[17px] leading-[1.75] text-landing-body">{lead}</p>
      <div role="img" aria-label="새 공고가 들어오면 우리 회사와의 적합도를 분석하는 흐름" className="mt-4 h-[300px] perspective-[1400px]">
        <div className="relative h-[300px] w-[500px] transform-3d [transform:rotateY(-16deg)_rotateX(10deg)_rotateZ(4deg)]">
          <svg aria-hidden="true" width="500" height="300" viewBox="0 0 500 300" className="absolute inset-0">
            <defs>
              <marker id="auth-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                <path d="M0 0 L10 5 L0 10 z" fill="var(--landing-arrow-head)" />
              </marker>
            </defs>
            <path d="M120 186 C 120 240, 170 244, 232 232" fill="none" stroke="var(--landing-arrow)" strokeWidth="2" markerEnd="url(#auth-arrow)" />
          </svg>
          <NoticeCard className="top-0 left-2 w-[210px]" />
          <FitCard className="top-[56px] left-[244px] w-[250px]" />
        </div>
      </div>
    </div>
  );
}
