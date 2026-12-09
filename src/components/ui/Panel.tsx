import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";

/**
 * 회색 패널: 제목 줄 + 안에 흰 카드·목록 (DESIGN.md Panel).
 * 패널 안에는 흰 카드를 둘 수 있고, 패널 안에 패널은 두지 않는다
 */
export function Panel({
  id,
  title,
  count,
  action,
  children,
  className = "",
}: {
  id: string;
  title: ReactNode;
  count?: number | null;
  action?: { href: string; label: string } | ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section aria-labelledby={id} className={`flex min-w-0 flex-col gap-3 rounded-xl border border-line bg-panel p-3 md:p-4 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-0.5">
        <h2 id={id} className="m-0 flex scroll-mt-6 items-center gap-2 text-[16px] leading-[1.4] font-semibold">
          {title}
          {count ? (
            <span className="flex h-[22px] min-w-[22px] items-center justify-center rounded-full border border-line bg-surface px-1.5 text-[12px] font-semibold text-ink-2">
              {count}
            </span>
          ) : null}
        </h2>
        {isLink(action) ? <PanelLink {...action} /> : action}
      </div>
      {children}
    </section>
  );
}

function isLink(a: unknown): a is { href: string; label: string } {
  return !!a && typeof a === "object" && "href" in a && "label" in a && typeof (a as { href: unknown }).href === "string";
}

export function PanelLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-0.5 text-[13px] font-medium text-ink-2 hover:text-ink">
      {label}
      <ChevronRight size={15} strokeWidth={2} aria-hidden="true" />
    </Link>
  );
}

/** 패널 안 흰 카드 */
export const panelCard = "flex min-w-0 flex-col rounded-lg border border-line bg-surface";
