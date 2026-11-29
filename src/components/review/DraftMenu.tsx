"use client";

import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { OpenSubmitDialog, type SubmitProps } from "@/components/tracking/SubmitDialog";
import { useDismiss } from "@/components/ui/useDismiss";
import { ReviewRequestDialog } from "./ReviewRequestDialog";

/** 초안 화면의 더 보기 메뉴. 창은 <details> 밖에 그려야 메뉴가 닫혀도 남는다 */
export function DraftMenu({ submit, submitLabel, again }: { submit: SubmitProps; submitLabel: string | null; again: boolean }) {
  const menu = useDismiss<HTMLDetailsElement>();
  const [open, setOpen] = useState<"submit" | "review" | null>(null);
  const show = (what: "submit" | "review") => {
    menu.current?.removeAttribute("open");
    setOpen(what);
  };
  const item = "flex min-h-10 items-center rounded-md px-3 text-left text-[13px] font-medium text-ink-2 hover:bg-surface-subtle";
  if (!submitLabel && !again) return null;
  return (
    <>
      <details ref={menu} className="relative">
        <summary
          aria-label="더 보기"
          className="flex size-11 cursor-pointer list-none items-center justify-center rounded-full bg-surface-subtle text-ink-2 hover:bg-surface-sunken [&::-webkit-details-marker]:hidden"
        >
          <MoreHorizontal size={18} strokeWidth={2.2} aria-hidden="true" />
        </summary>
        <div className="absolute right-0 z-20 mt-2 flex w-52 flex-col rounded-lg border border-line bg-surface p-1 shadow-card">
          {again ? (
            <button type="button" onClick={() => show("review")} className={item}>
              다시 리뷰 요청
            </button>
          ) : null}
          {submitLabel ? (
            <button type="button" onClick={() => show("submit")} className={item}>
              {submitLabel}
            </button>
          ) : null}
        </div>
      </details>
      {open === "submit" ? <OpenSubmitDialog {...submit} onClose={() => setOpen(null)} /> : null}
      {open === "review" ? <ReviewRequestDialog applicationId={submit.applicationId} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
