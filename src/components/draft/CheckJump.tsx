"use client";

import { useRef } from "react";
import { ArrowDown } from "lucide-react";

/**
 * "확인 필요 N곳" 칩. 누를 때마다 확인 필요가 있는 다음 섹션·칸으로 간다(끝이면 처음으로).
 * 바뀐 곳만 보기로 숨긴 섹션이면 #sec-N 주소로 바꿔 ChangesProvider가 전체를 펼치게 한다
 */
export function CheckJump({ count, orders }: { count: number; orders: number[] }) {
  const last = useRef(-1);
  if (!orders.length) return null;
  const go = () => {
    // 화면 위쪽보다 아래에 있는 첫 섹션 (간 곳은 위에 붙으므로 빠진다). 페이지 끝이라 올라가지 못한 곳이면 그다음, 없으면 처음으로
    const els = orders.map((o) => ({ o, el: document.getElementById(`sec-${o}`) }));
    const below = els.filter(({ el }) => !el || el.hidden || el.getBoundingClientRect().top > 120);
    const next = (below[0]?.o === last.current ? below[1] : below[0]) ?? els[0];
    last.current = next.o;
    if (!next.el || next.el.hidden) {
      location.hash = `sec-${next.o}`;
      return;
    }
    next.el.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    // 키보드·스크린리더도 그 자리로
    const heading = next.el.querySelector<HTMLElement>("h2, input, textarea");
    heading?.setAttribute("tabindex", heading.getAttribute("tabindex") ?? "-1");
    heading?.focus({ preventScroll: true });
  };
  return (
    <button
      type="button"
      onClick={go}
      title="확인 필요가 있는 다음 곳으로"
      className="inline-flex items-center gap-1 rounded-full bg-check-bg px-2.5 py-1 font-semibold text-check-fg hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      확인 필요 {count}곳
      <ArrowDown size={13} strokeWidth={2.4} aria-hidden="true" />
      <span className="sr-only">· 다음 곳으로 이동</span>
    </button>
  );
}
