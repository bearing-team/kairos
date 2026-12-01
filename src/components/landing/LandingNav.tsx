import Link from "next/link";
import { Brand, CONTAINER, PRESS, SECTIONS } from "./ui";

const LINKS = [
  { href: `#${SECTIONS.how}`, label: "동작 방식" },
  { href: `#${SECTIONS.features}`, label: "기능" },
  { href: `#${SECTIONS.contact}`, label: "문의" },
];

/** 히어로 배경 위에 겹쳐 둔다. 높이 84px */
export function LandingNav() {
  return (
    <header className="absolute inset-x-0 top-0 z-10">
      <div className={`${CONTAINER} flex h-[84px] items-center justify-between gap-10`}>
        <Brand />
        <nav aria-label="소개 메뉴" className="hidden flex-1 justify-end gap-12 text-[15px] md:flex">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className={`rounded-sm text-landing-nav hover:text-landing-point-text ${PRESS}`}>
              {l.label}
            </a>
          ))}
        </nav>
        <Link
          href="/login"
          className={`flex h-11 items-center rounded-full bg-landing-ink px-5 text-[14px] font-semibold text-white hover:bg-landing-ink-hover md:h-10 ${PRESS}`}
        >
          로그인
        </Link>
      </div>
    </header>
  );
}
