"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ITEMS, isActive } from "./nav-items";
import { IconCount } from "./SidebarNav";

type Counts = Partial<Record<string, number>>;

/** <768: 사이드바 대신 하단 탭바 (홈/공고/행사/보드/요청/프로필) */
export function MobileTabBar({ counts }: { counts?: Counts }) {
  return <MobileTabBarList pathname={usePathname()} counts={counts} />;
}

/** counts: 아이콘 위 숫자 (지금은 요청 = "내 차례" 수) */
export function MobileTabBarList({ pathname, counts = {} }: { pathname: string | null; counts?: Counts }) {
  return (
    <nav
      aria-label="주 메뉴"
      className="fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {NAV_ITEMS.filter((i) => i.inTabBar).map(({ href, shortLabel, icon: Icon }) => {
        const active = pathname !== null && isActive(pathname, href);
        const count = counts[href];
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            aria-label={count ? `${shortLabel} ${count}` : undefined}
            className={[
              "flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[12px]",
              active ? "font-semibold text-accent" : "font-medium text-ink-3",
            ].join(" ")}
          >
            <span className="relative">
              <Icon size={20} strokeWidth={2} aria-hidden="true" />
              {count ? <IconCount count={count} className="-top-2 left-3" /> : null}
            </span>
            {shortLabel}
          </Link>
        );
      })}
    </nav>
  );
}
