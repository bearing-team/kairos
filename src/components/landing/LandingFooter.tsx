import { CONTAINER, PRESS, SECTIONS } from "./ui";

// TODO(landing): 이용약관·개인정보처리방침 페이지가 생기면 실제 주소로 바꾼다
const LEGAL = [
  { href: "#", label: "이용약관" },
  { href: "#", label: "개인정보처리방침" },
];

/** 내비의 "문의"가 여기로 온다 */
export function LandingFooter() {
  return (
    <footer id={SECTIONS.contact} className="border-t border-landing-line">
      <div className={`${CONTAINER} flex flex-wrap items-center justify-between gap-4 py-8 text-[13px] text-landing-sub`}>
        {/* TODO(landing): 문의 연락처가 정해지면 여기에 넣는다 */}
        <span>Kairos · 베어링(주) · 부산</span>
        <span className="flex gap-5">
          {LEGAL.map((l) => (
            <a
              key={l.label}
              href={l.href}
              className={`flex min-h-11 items-center rounded-sm text-landing-nav hover:text-landing-point-text md:min-h-0 ${PRESS}`}
            >
              {l.label}
            </a>
          ))}
        </span>
      </div>
    </footer>
  );
}
