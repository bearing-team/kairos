"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { NAV_ITEMS, isActive } from "./nav-items";

type Props = { counts?: Partial<Record<string, number>> };

export function SidebarNav(props: Props) {
  const status = useSearchParams().get("status");
  return <SidebarNavList {...props} pathname={usePathname()} status={status} />;
}

/** pathname이 null이면 활성 표시 없이 그린다 (Suspense 대체 화면용) */
export function SidebarNavList({ counts = {}, pathname, status }: Props & { pathname: string | null; status?: string | null }) {
  return (
    <div className="flex flex-col gap-4">
      {GROUPS.map((g, gi) => (
        <div key={g.key} className="flex flex-col gap-1">
          {gi > 0 ? <div aria-hidden="true" className="mx-2 mb-3 h-px bg-line" /> : null}
          <span className="hidden px-3 pb-1 text-[12px] font-medium text-ink-3 xl:block">{g.label}</span>
          {NAV_ITEMS.filter((i) => i.group === g.key).map(({ href, label, icon: Icon }) => {
            const active = pathname !== null && isActive(pathname, href, status);
            const count = counts[href];
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                title={label}
                // 아이콘만 보일 때 숫자만 읽히지 않게
                aria-label={count ? `${label} ${count}` : label}
                className={[
                  "relative flex h-10 items-center gap-2.5 rounded-md border px-3 text-[14px] transition-colors duration-[120ms] ease-brand",
                  "justify-center xl:justify-start",
                  active ? "border-line bg-surface font-semibold text-accent-text" : "border-transparent font-medium text-ink-2 hover:bg-surface-subtle",
                ].join(" ")}
              >
                <Icon size={18} strokeWidth={2} aria-hidden="true" className="flex-none" />
                <span className="hidden flex-1 xl:inline">{label}</span>
                {/* 아이콘만 보이는 폭(768~1199)에서는 아이콘 위에 */}
                {count ? <IconCount count={count} className="top-1 right-1 xl:hidden" /> : null}
                {count ? (
                  <span className="hidden h-[22px] min-w-[22px] items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-bold text-white xl:flex">{count}</span>
                ) : null}
              </Link>
            );
          })}
        </div>
      ))}
    </div>
  );
}

const GROUPS = [
  { key: "info", label: "정보" },
  { key: "work", label: "작업" },
  { key: "manage", label: "관리" },
] as const;

/** 아이콘 위 숫자 (아이콘 사이드바·하단 탭바). 99를 넘으면 99+ */
export function IconCount({ count, className = "" }: { count: number; className?: string }) {
  return (
    <span
      className={`absolute flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[11px] leading-none font-semibold text-white ring-2 ring-sidebar ${className}`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
