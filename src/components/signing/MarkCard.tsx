"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { removeMyMark } from "@/app/(app)/company/sign-actions";
import { buttonClass } from "@/components/ui/Button";
import { MARK_LABEL, type MarkKind } from "@/lib/signing";
import { MarkDialog } from "./MarkDialog";

/** 서명·도장 한 칸: 미리보기 + 등록·바꾸기. 개인 것은 지우기도 */
export function MarkCard({ kind, mark, meta }: { kind: MarkKind; mark: { id: string } | null; meta: string | null }) {
  const [open, setOpen] = useState<"draw" | "image" | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const label = MARK_LABEL[kind];

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="m-0 text-[16px] font-bold">{label}</h3>
        {meta ? <span className="text-[12px] text-ink-3">{meta}</span> : null}
      </div>
      <div className="flex h-[150px] items-center justify-center rounded-lg bg-surface-subtle">
        {mark ? (
          // eslint-disable-next-line @next/next/no-img-element -- 로그인한 사람만 받는 작은 PNG
          <img src={`/api/sign-marks/${mark.id}`} alt={`등록한 ${label}`} className="max-h-[120px] max-w-[80%] object-contain" />
        ) : (
          <span className="text-[13px] text-ink-3">아직 없어요</span>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {kind === "signature" ? (
          <button type="button" onClick={() => setOpen("draw")} className={buttonClass(mark ? "outline" : "primary", "sm")}>
            {mark ? "다시 그리기" : "직접 그리기"}
          </button>
        ) : null}
        <button type="button" onClick={() => setOpen("image")} className={buttonClass(mark || kind === "signature" ? "outline" : "primary", "sm")}>
          {mark && kind !== "signature" ? "이미지 바꾸기" : "이미지 올리기"}
        </button>
        {mark && kind !== "corp_seal" ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (!window.confirm(`${label}을 지울까요? 이미 날인한 문서는 그대로예요`)) return;
              start(async () => {
                const r = await removeMyMark(kind);
                if (!r.ok) setError(r.message);
                router.refresh();
              });
            }}
            className={buttonClass("soft", "sm", "text-ink-2")}
          >
            지우기
          </button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="m-0 text-[13px] text-urgent-text">
          {error}
        </p>
      ) : null}
      {open ? <MarkDialog kind={kind} initialMode={open} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}
