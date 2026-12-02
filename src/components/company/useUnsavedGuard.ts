"use client";

import { useEffect, useState, type RefObject } from "react";

const MESSAGE = "저장하지 않은 내용이 있어요. 이 페이지를 떠날까요?";

/**
 * 폼을 고친 뒤 저장하지 않고 떠나려 하면 묻는다 (창 닫기·새로고침, 앱 안 링크).
 * saved가 바뀌면(저장 성공) 고친 상태를 지운다. 같은 페이지 안의 #앵커 이동은 묻지 않는다
 */
export function useUnsavedGuard(formRef: RefObject<HTMLFormElement | null>, saved: unknown): boolean {
  const [dirty, setDirty] = useState(false);
  // 저장이 성공하면(saved가 새 값) 고친 상태를 지운다. 렌더 중에 맞춘다 (effect에서 setState 하지 않게)
  const [seen, setSeen] = useState(saved);
  if (saved !== seen) {
    setSeen(saved);
    if (saved) setDirty(false);
  }

  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const mark = () => setDirty(true);
    form.addEventListener("input", mark);
    form.addEventListener("change", mark);
    return () => {
      form.removeEventListener("input", mark);
      form.removeEventListener("change", mark);
    };
  }, [formRef]);

  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    // Next <Link>보다 먼저(캡처 단계) 잡아서, 취소하면 이동 자체를 막는다
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const to = new URL(a.href, location.href);
      if (to.origin !== location.origin) return;
      if (to.pathname === location.pathname && to.search === location.search) return;
      if (!window.confirm(MESSAGE)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", click, true);
    };
  }, [dirty]);

  return dirty;
}
