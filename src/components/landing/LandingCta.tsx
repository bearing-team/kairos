import { CONTAINER, StartButton } from "./ui";

export function LandingCta() {
  return (
    <section aria-labelledby="landing-cta" className={`${CONTAINER} pt-20 pb-16 md:pt-28 md:pb-24`}>
      <div className="flex flex-col gap-6 rounded-[32px] bg-landing-tint px-7 py-10 md:flex-row md:flex-wrap md:items-center md:justify-between md:px-12 md:py-14">
        <h2 id="landing-cta" className="m-0 text-[26px] leading-[1.3] font-bold tracking-[-0.035em] text-landing-ink md:text-[36px]">
          회사 정보를 한 번 입력하면 <br className="hidden md:inline" />
          내일 아침부터 공고가 쌓여요
        </h2>
        <StartButton />
      </div>
    </section>
  );
}
