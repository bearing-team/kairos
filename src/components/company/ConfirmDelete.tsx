"use client";

import { useState, useTransition, type ReactNode } from "react";

type Result = { ok?: boolean; message?: string } | null | void;

/**
 * 지우기 버튼: 확인 창 → 서버 액션 → 지우는 중 표시. 실패하면 버튼 옆에 알린다.
 * 회사 프로필의 아이템 카드·제외 규칙·실적 줄처럼 초안·매칭 재료를 지울 때 쓴다
 */
export function ConfirmDelete({
  action,
  confirm,
  label,
  pendingLabel = "지우는 중",
  className,
  children,
}: {
  action: () => Promise<Result>;
  confirm: string;
  /** 스크린 리더용 이름 (아이콘 버튼일 때) */
  label?: string;
  pendingLabel?: string;
  className: string;
  children: ReactNode;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        aria-label={label}
        disabled={pending}
        aria-busy={pending || undefined}
        onClick={() => {
          if (!window.confirm(confirm)) return;
          setError(null);
          start(async () => {
            try {
              const r = await action();
              if (r && r.ok === false) setError(r.message ?? "지우지 못했어요");
            } catch (e) {
              // redirect()는 그대로 던져 Next가 처리하게 둔다
              if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_REDIRECT")) throw e;
              setError("지우지 못했어요. 잠시 뒤 다시 해 주세요");
            }
          });
        }}
        className={className}
      >
        {pending && !label ? pendingLabel : children}
      </button>
      {error ? (
        <span role="alert" className="text-[12px] text-urgent-text">
          {error}
        </span>
      ) : null}
    </span>
  );
}
