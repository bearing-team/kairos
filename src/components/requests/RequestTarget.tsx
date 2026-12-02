"use client";

import { useEffect } from "react";

const SECTION_HASH = /^#sec-\d+$/;

/** 잠깐 테두리로 강조한다. 움직임 줄이기 설정이면 이동만 */
function flash(el: HTMLElement) {
  if (typeof el.animate !== "function" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  el.animate([{ boxShadow: "0 0 0 3px var(--color-accent)" }, { boxShadow: "0 0 0 3px var(--color-accent)", offset: 0.6 }, { boxShadow: "0 0 0 3px transparent" }], {
    duration: 1800,
    easing: "ease-out",
  });
}

/**
 * 요청·코멘트의 섹션 링크(`#sec-N`)로 들어오면 그 섹션으로 내려가 잠깐 강조한다.
 * 앱 안에서 옮겨 오면 초안이 Suspense로 늦게 그려져 Next.js가 위치를 못 찾으므로, 여기서 그려진 뒤 다시 찾는다.
 * 바뀐 곳만 보기로 숨긴 섹션은 ChangesProvider가 펼칠 때까지 잠깐 기다린다
 */
export function RequestTarget() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const go = (hash: string) => {
      clearTimeout(timer);
      if (!SECTION_HASH.test(hash)) return;
      let tries = 0;
      const tick = () => {
        const el = document.getElementById(hash.slice(1));
        if (!el || el.hidden) {
          if (tries++ < 20) timer = setTimeout(tick, 100);
          return;
        }
        el.scrollIntoView({ block: "start" });
        flash(el);
      };
      timer = setTimeout(tick, 0);
    };
    const onHash = () => go(location.hash);
    // 같은 화면 안의 섹션 링크(오른쪽 패널의 요청 등)도 강조한다. 이동은 브라우저·Next.js가 한다
    const onClick = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href*="#sec-"]') : null;
      if (a && a.pathname === location.pathname) go(a.hash);
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    document.addEventListener("click", onClick);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("hashchange", onHash);
      document.removeEventListener("click", onClick);
    };
  }, []);
  return null;
}
