import { CONTAINER, SECTIONS } from "./ui";

const STEPS = [
  { title: "공고 모으기", text: "매일 아침 새 공고를 가져오고 같은 공고는 하나로 합쳐요." },
  { title: "적합도 매기기", text: "업력·지역·업종으로 거르고 맞는 이유와 확인할 요건을 붙여요." },
  { title: "초안 만들기", text: "공고 양식의 섹션과 분량에 맞춰 회사 정보로 초안을 써요." },
  { title: "함께 리뷰", text: "팀원이 섹션별로 코멘트하고 마감 전까지 진행 상태를 같이 봐요." },
];

export function Steps() {
  return (
    <section id={SECTIONS.how} aria-labelledby="landing-steps" className={`${CONTAINER} flex flex-col gap-8 pt-20 md:gap-10 md:pt-28`}>
      <h2 id="landing-steps" className="m-0 text-[32px] leading-[1.25] font-medium tracking-[-0.04em] text-landing-title md:text-[44px]">
        공고에서 초안까지,
        <br />
        <b className="font-bold text-landing-ink">네 단계면 끝나요</b>
      </h2>
      <ol className="m-0 grid list-none grid-cols-1 gap-4 p-0 md:grid-cols-[repeat(auto-fit,minmax(240px,1fr))]">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex flex-col gap-3.5 rounded-[22px] bg-white p-7">
            <span
              aria-hidden="true"
              className="flex size-10 items-center justify-center rounded-full bg-landing-tint-2 text-[15px] font-extrabold text-landing-point-text"
            >
              {i + 1}
            </span>
            <h3 className="m-0 text-[20px] font-bold text-landing-ink">{s.title}</h3>
            <p className="m-0 text-[15px] leading-[1.65] text-landing-body">{s.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
