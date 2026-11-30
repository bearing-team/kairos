import { CONTAINER } from "./ui";

export function SourceStrip() {
  return (
    <div className={`${CONTAINER} flex flex-wrap items-center gap-x-12 gap-y-4 pb-16 text-[14px] text-landing-strip`}>
      <span className="leading-[1.5]">
        매일 확인하는
        <br />
        공고 출처
      </span>
      <span className="text-[20px] font-extrabold text-landing-source">기업마당</span>
      <span className="text-[20px] font-extrabold text-landing-source">K-Startup</span>
      <span className="text-[16px] font-semibold text-landing-source">+ 지자체·진흥원 공고는 링크로 추가</span>
    </div>
  );
}
