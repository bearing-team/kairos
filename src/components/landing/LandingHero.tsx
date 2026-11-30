import { CONTAINER, StartButton } from "./ui";

/** children은 오른쪽(모바일은 아래) 흐름 카드 */
export function LandingHero({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${CONTAINER} flex flex-col gap-12 pt-10 pb-16 md:flex-row md:flex-wrap md:items-center md:gap-10 md:pt-[72px] md:pb-24`}>
      <div className="flex animate-rise flex-col gap-7 md:flex-[1_1_480px]">
        <h1 className="m-0 text-[40px] leading-[1.2] font-medium tracking-[-0.045em] text-landing-title md:text-[66px]">
          맞는 지원사업을
          <br />
          <span className="relative inline-block font-bold text-landing-ink">
            자동으로
            <svg
              aria-hidden="true"
              viewBox="0 0 200 16"
              preserveAspectRatio="none"
              className="absolute -bottom-1 left-0 h-2.5 w-full text-landing-point-line md:-bottom-1.5 md:h-3.5"
            >
              <path d="M2 11 C 55 3, 120 3, 198 9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            </svg>
          </span>
          <br />
          찾아드려요
        </h1>
        <p className="m-0 max-w-[480px] text-[17px] leading-[1.75] text-landing-body">
          매일 들어오는 정부지원사업 공고를 우리 회사 정보와 비교해 점수를 매기고, 진행할 공고는 사업계획서 초안까지 만들어 둬요.
        </p>
        <StartButton className="md:self-start" />
      </div>
      {children}
    </div>
  );
}
