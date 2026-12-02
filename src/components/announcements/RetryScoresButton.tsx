"use client";

import { useActionState } from "react";
import { RotateCw } from "lucide-react";
import { retryScores, type RetryState } from "@/app/(app)/announcements/actions";

/** 점수를 못 매긴 공고를 모두 다시 매기기 (목록 위 배너) */
export function RetryScoresButton() {
  const [state, action, pending] = useActionState<RetryState, FormData>(retryScores, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <button type="submit" disabled={pending || !!state?.ok} className="inline-flex items-center gap-1.5 font-semibold text-accent hover:text-accent-hover disabled:opacity-60">
        <RotateCw size={14} strokeWidth={2.2} aria-hidden="true" className={pending ? "animate-spin" : ""} />
        {pending ? "다시 매기는 중" : "모두 다시 매기기"}
      </button>
      {state ? (
        <span role="status" className={state.ok ? "text-ink-3" : "text-urgent-text"}>
          {state.message}
        </span>
      ) : null}
    </form>
  );
}
