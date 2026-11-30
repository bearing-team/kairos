import { CONTAINER, PRESS, SECTIONS } from "./ui";

const CARD = "flex flex-col gap-5 rounded-[28px] p-7 md:flex-[1_1_556px] md:p-12";
const HEADING = "m-0 text-[28px] leading-[1.3] font-bold tracking-[-0.035em] md:text-[38px]";

export function ProblemCards() {
  return (
    <section
      id={SECTIONS.features}
      aria-label="기능"
      className={`${CONTAINER} flex flex-col gap-5 pt-16 md:flex-row md:flex-wrap md:pt-24`}
    >
      <article className={`${CARD} landing-dark bg-landing-ink text-white`}>
        <h2 className={HEADING}>
          공고문 읽느라
          <br />한 주가 지나가나요
        </h2>
        <p className="m-0 text-[16px] leading-[1.75] text-landing-on-ink">
          사이트 여러 곳을 돌고, 수십 쪽 공고문에서 자격 요건을 찾고, 사업계획서는 매번 처음부터. Kairos가 그 앞부분을 대신해요.
        </p>
        <a
          href={`#${SECTIONS.how}`}
          className={`mt-2 flex h-[46px] items-center justify-center rounded-full bg-white px-5 text-[14px] font-bold text-landing-ink hover:bg-landing-tint-2 md:self-start ${PRESS}`}
        >
          동작 방식 보기
        </a>
      </article>
      <article className={`${CARD} bg-white`}>
        <h2 className={`${HEADING} text-landing-ink`}>초안은 우리 정보로만</h2>
        <p className="m-0 text-[16px] leading-[1.75] text-landing-body">
          회사 프로필에 없는 숫자와 실적은 지어내지 않고 표시해 둬요. 팀은 표시된 곳만 채우면 돼요.
        </p>
        <p className="m-0 rounded-[18px] bg-landing-tint-3 p-5 text-[15px] leading-[1.8]">
          직전 연도 매출은{" "}
          <span className="rounded-[6px] bg-check-bg px-1.5 py-0.5 font-semibold text-check-fg">확인 필요: 매출액</span> 이며, 부산 지역
          파일럿을 거쳐 확대합니다.
        </p>
      </article>
    </section>
  );
}
