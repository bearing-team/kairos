"use client";

import { useActionState } from "react";
import { clearExpired } from "@/app/(app)/interested/actions";
import type { ActionState } from "@/app/(app)/applications/actions";
import { submitWith } from "@/components/form/useFormAction";

/** 마감 지난 관심 공고를 제외로 정리 (한 건 / 모두). 묻고 나서 서버가 다시 확인한다 */
export function ClearExpired({ ids, label, className }: { ids: string[]; label: string; className: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(clearExpired.bind(null, ids), null);
  const ask = ids.length > 1 ? `마감 지난 관심 공고 ${ids.length}건을 정리할까요?` : "이 공고를 정리할까요?";
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`${ask}\n제외(사유: 마감이 지나 지원하지 않았어요)로 옮겨요. 제외 탭에서 다시 검토할 수 있어요.`)) {
          e.preventDefault();
          return;
        }
        submitWith(action)(e);
      }}
      className="flex flex-col items-end gap-1"
    >
      <button type="submit" disabled={pending} className={className}>
        {pending ? "정리하는 중" : label}
      </button>
      {state ? (
        <p role={state.ok ? "status" : "alert"} className={`m-0 text-[12px] ${state.ok ? "text-ink-3" : "text-urgent-text"}`}>
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
