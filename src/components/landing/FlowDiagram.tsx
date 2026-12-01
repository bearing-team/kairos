import { Check } from "lucide-react";

/** 폭은 쓰는 쪽에서 정한다 (w-full과 w-[…]를 같이 쓰면 w-full이 이긴다) */
const CARD = "flex flex-col gap-2.5 rounded-[18px] md:absolute";
const WHITE = "bg-white shadow-landing";
const PILL = "flex items-center justify-center rounded-full bg-landing-ink text-[12px] font-bold text-white";

const COMPANY = ["부산 본점", "SW 업종", "업력 1년"];
const CHECKS = [
  { label: "지역 요건", value: "맞음", color: "text-landing-ink" },
  { label: "업종 요건", value: "맞음", color: "text-landing-ink" },
  { label: "매출 실적", value: "확인 필요", color: "text-urgent-text" },
];

/**
 * 공고 → 우리 회사 → 적합도 분석 → 초안. 카드 속 내용은 예시다.
 * 768px부터는 560×520 판에 절대 위치로 놓고 기울인다. 그보다 좁으면 세로로 쌓고 아래 화살표로 잇는다
 */
export function FlowDiagram() {
  return (
    <div
      role="img"
      aria-label="공고가 들어와 적합도 분석을 거쳐 초안이 되는 흐름"
      className="animate-rise md:h-[520px] md:flex-[1_1_560px] md:perspective-[1400px]"
    >
      <div className="flex flex-col items-center gap-2 md:relative md:mx-auto md:block md:h-[520px] md:w-[560px] md:[transform:rotateY(-16deg)_rotateX(10deg)_rotateZ(4deg)] md:transform-3d">
        <CurvedArrows />

        <NoticeCard className="w-full md:top-[30px] md:left-5 md:w-[210px]" />

        <DownArrow />

        <div className={`${CARD} ${WHITE} w-full p-4 md:top-10 md:left-[360px] md:w-[170px]`}>
          <span className="text-[12px] font-bold text-landing-sub">우리 회사</span>
          {COMPANY.map((label) => (
            <span key={label} className="flex h-[34px] items-center justify-between rounded-[10px] bg-landing-tint-3 px-3 text-[13px] font-semibold">
              {label}
              <b className="text-landing-point-text">✓</b>
            </span>
          ))}
        </div>

        <DownArrow />

        <FitCard className="w-full md:top-[250px] md:left-[90px] md:w-[250px]" />

        <DownArrow />

        <div className={`${CARD} w-full items-center bg-landing-tint px-4 py-[18px] text-center md:top-[330px] md:left-[400px] md:w-[140px]`}>
          <span className="flex size-11 items-center justify-center rounded-full bg-landing-point text-white">
            <Check size={22} strokeWidth={2.8} aria-hidden="true" />
          </span>
          <span className="text-[14px] leading-[1.4] font-bold text-landing-title">
            초안 준비 완료
            <br />6 / 9 섹션
          </span>
        </div>
      </div>
    </div>
  );
}

/** 새 공고 예시 카드. 로그인 화면(AuthShowcase)도 쓴다 */
export function NoticeCard({ className }: { className: string }) {
  return (
    <div className={`${CARD} ${WHITE} p-[18px] ${className}`}>
      <span className="flex items-center gap-2 text-[12px] text-landing-sub">
        <span className="flex size-6 items-center justify-center rounded-full bg-landing-badge text-[11px] font-extrabold text-landing-point-text">
          부
        </span>
        오늘 새 공고
      </span>
      <span className="text-[15px] leading-[1.4] font-extrabold text-landing-ink">부산 SW기업 성장지원사업</span>
      <span className="text-[18px] font-bold text-landing-ink">최대 5천만원</span>
      <span className={`${PILL} h-8`}>공고 확인</span>
    </div>
  );
}

/** 적합도 예시 카드. 로그인 화면(AuthShowcase)도 쓴다 */
export function FitCard({ className }: { className: string }) {
  return (
    <div className={`${CARD} ${WHITE} p-5 ${className}`}>
      <span className="text-[15px] font-extrabold text-landing-ink">적합도 분석</span>
      {CHECKS.map((c) => (
        <span key={c.label} className="flex justify-between text-[13px] text-landing-sub">
          {c.label}
          <b className={c.color}>{c.value}</b>
        </span>
      ))}
      <span className="flex items-baseline justify-between text-[13px] text-landing-sub">
        적합도<b className="text-[24px] text-landing-point-text">85</b>
      </span>
      <span className={`${PILL} h-[34px]`}>초안 만들기</span>
    </div>
  );
}

const CURVES = ["M230 110 C 300 110, 320 110, 352 110", "M440 210 C 440 240, 330 230, 300 262", "M330 430 C 380 450, 400 440, 420 420"];

function CurvedArrows() {
  return (
    <svg aria-hidden="true" width="560" height="520" viewBox="0 0 560 520" className="absolute inset-0 hidden md:block">
      <defs>
        <marker id="landing-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--landing-arrow-head)" />
        </marker>
      </defs>
      {CURVES.map((d) => (
        <path key={d} d={d} fill="none" stroke="var(--landing-arrow)" strokeWidth="2" markerEnd="url(#landing-arrow)" />
      ))}
    </svg>
  );
}

function DownArrow() {
  return (
    <svg aria-hidden="true" width="14" height="32" viewBox="0 0 14 32" className="flex-none md:hidden">
      <path d="M7 0 V22" stroke="var(--landing-arrow)" strokeWidth="2" />
      <path d="M0 20 H14 L7 32 z" fill="var(--landing-arrow-head)" />
    </svg>
  );
}
