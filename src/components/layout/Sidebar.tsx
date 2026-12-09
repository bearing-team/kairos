import Link from "next/link";
import { Suspense } from "react";
import { Search } from "lucide-react";
import { HOME_PATH } from "@/lib/routes";
import { LogoMark } from "./LogoMark";
import { SidebarNavList } from "./SidebarNav";
import { SidebarNavWithCounts } from "./SidebarNavWithCounts";
import { CompanyCard, CompanyCardSkeleton } from "./CompanyCard";
import { UserMenu } from "./UserMenu";

/** ≥1200 전체 / 768~1199 아이콘만(72) / <768 숨김(하단 탭바). 회색 바탕 + 흰 활성 상자 (DESIGN.md Sidebar) */
export function Sidebar() {
  return (
    <nav
      aria-label="주 메뉴"
      className="sticky top-0 hidden h-dvh w-[72px] flex-none flex-col gap-5 overflow-y-auto border-r border-line bg-sidebar px-3 py-5 md:flex xl:w-[var(--sidebar-w)] xl:px-4"
    >
      <Link
        href={HOME_PATH}
        className="flex items-center justify-center gap-2.5 rounded-lg xl:justify-start xl:border xl:border-line xl:bg-surface xl:px-3 xl:py-2.5"
      >
        <LogoMark size={30} />
        <span className="hidden flex-col leading-[1.3] xl:flex">
          <span className="text-[16px] font-bold">Kairos</span>
          <span className="text-[11px] text-ink-3">베어링 내부 툴</span>
        </span>
      </Link>

      {/* 공고 검색: 전체 공고 화면의 검색으로 보낸다 */}
      <form action="/announcements" role="search" className="hidden xl:block">
        <label className="flex h-[38px] items-center gap-2 rounded-md border border-line bg-surface-sunken px-3 text-ink-3 focus-within:bg-surface">
          <Search size={15} strokeWidth={2} aria-hidden="true" className="flex-none" />
          <span className="sr-only">공고 찾기</span>
          <input
            type="search"
            name="q"
            placeholder="공고 찾기"
            className="min-w-0 flex-1 border-0 bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-3"
          />
        </label>
      </form>

      <Suspense fallback={<SidebarNavList pathname={null} />}>
        <SidebarNavWithCounts />
      </Suspense>

      <div className="mt-auto hidden flex-col gap-4 xl:flex">
        <Suspense fallback={<CompanyCardSkeleton />}>
          <CompanyCard />
        </Suspense>
        <Suspense fallback={null}>
          <UserMenu />
        </Suspense>
      </div>
    </nav>
  );
}
