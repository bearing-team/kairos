import Link from "next/link";

/** 칩 모양의 링크 탭 (URL로 상태 유지). 선택은 잉크 칩 */
export function LinkTabs({ items, current, label }: { items: { key: string; label: string; href: string }[]; current: string; label: string }) {
  return (
    <nav aria-label={label} className="flex w-fit max-w-full gap-1.5 overflow-x-auto">
      {items.map((t) => {
        const active = t.key === current;
        return (
          <Link
            key={t.key}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={[
              "flex h-9 items-center rounded-full border px-4 text-[13px] whitespace-nowrap transition-colors duration-[200ms]",
              active ? "border-ink-button bg-ink-button font-semibold text-white" : "border-line bg-surface font-medium text-ink-2 hover:bg-row-hover hover:text-ink",
            ].join(" ")}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
