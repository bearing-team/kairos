"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

const Mark = createContext<(key: string, dirty: boolean) => void>(() => {});
const Has = createContext(false);

/** 초안 화면에서 저장하지 않은 입력이 있는지. 있으면 리뷰 요청·결과 보내기를 막는다 */
export function UnsavedProvider({ children }: { children: ReactNode }) {
  const [keys, setKeys] = useState<ReadonlySet<string>>(new Set());
  const mark = useCallback((key: string, dirty: boolean) => {
    setKeys((cur) => {
      if (cur.has(key) === dirty) return cur;
      const next = new Set(cur);
      if (dirty) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);
  return (
    <Mark.Provider value={mark}>
      <Has.Provider value={keys.size > 0}>{children}</Has.Provider>
    </Mark.Provider>
  );
}

/** 저장하지 않은 입력이 있는 동안 표시해 둔다 */
export function useMarkUnsaved(key: string, dirty: boolean) {
  const mark = useContext(Mark);
  useEffect(() => {
    mark(key, dirty);
    return () => mark(key, false);
  }, [mark, key, dirty]);
}

export const useHasUnsaved = () => useContext(Has);

/** 창 안에서 왜 보낼 수 없는지 알려 준다 */
export function UnsavedNotice() {
  return useHasUnsaved() ? (
    <p role="alert" className="m-0 rounded-lg bg-check-bg px-4 py-3 text-[13px] leading-[1.6] font-semibold text-check-fg">
      저장하지 않은 내용이 있어요. 창을 닫고 저장하거나 되돌린 뒤 다시 해 주세요.
    </p>
  ) : null;
}
