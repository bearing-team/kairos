"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

const ToastContext = createContext<(message: string) => void>(() => {});

/** 요청을 끝내면 카드가 목록에서 빠지므로, 어디로 갔는지 화면 아래에 잠깐 알린다 */
export function RequestToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((message: string) => {
    clearTimeout(timer.current);
    setToast({ id: Date.now(), message });
    timer.current = setTimeout(() => setToast(null), 4000);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 md:bottom-10">
        {toast ? (
          <div key={toast.id} role="status" className="rounded-full bg-ink-button px-5 py-2.5 text-[14px] font-semibold text-white shadow-card">
            {toast.message}
          </div>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}

/** 안내를 띄우는 함수. 제공자가 없으면(초안 화면 옆 패널) 아무것도 하지 않는다 */
export const useRequestToast = () => useContext(ToastContext);
