"use client";

import { useActionState } from "react";
import { CalendarPlus } from "lucide-react";
import { moveToEvent, type MoveState } from "@/app/(app)/announcements/actions";
import { buttonClass } from "@/components/ui/Button";

/** 뉴스레터 행사 줄 상세의 "행사로 옮기기". 만들면 그 행사 화면으로 간다 */
export function MoveToEventButton({ announcementId }: { announcementId: string }) {
  const [state, action, pending] = useActionState<MoveState, FormData>(moveToEvent.bind(null, announcementId), null);
  return (
    <form action={action} className="flex flex-col items-start gap-1">
      <button type="submit" disabled={pending} className={buttonClass("soft", "sm")}>
        <CalendarPlus size={14} strokeWidth={2.2} aria-hidden="true" />
        {pending ? "옮기는 중" : "행사로 옮기기"}
      </button>
      {state && !state.ok ? (
        <p role="status" className="m-0 text-[12px] text-urgent-text">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
