"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import type { TrackingState } from "@/app/(app)/history/actions";
import { submitWith } from "@/components/form/useFormAction";
import { buttonClass } from "@/components/ui/Button";

type Errors = Record<string, string>;

/**
 * 버튼을 누르면 열리는 입력 창. 열 때마다 폼을 새로 만들어 늘 지금 서버 값으로 시작한다.
 * (한 번에 하나만 열리므로 입력 칸 id = name이 겹치지 않는다)
 */
export function FormDialog({
  trigger,
  triggerClass,
  triggerLabel,
  title,
  description,
  action,
  submitLabel,
  tone = "primary",
  children,
}: {
  trigger: ReactNode;
  triggerClass: string;
  /** 버튼 글자만으로 무엇인지 모를 때 (예: 아이콘, "고치기") */
  triggerLabel?: string;
  title: string;
  description?: string;
  action: (fd: FormData) => Promise<TrackingState>;
  submitLabel: string;
  tone?: "primary" | "ink";
  children: (errors: Errors) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={triggerLabel} className={triggerClass}>
        {trigger}
      </button>
      {open ? (
        <OpenFormDialog title={title} description={description} action={action} submitLabel={submitLabel} tone={tone} onClose={() => setOpen(false)}>
          {children}
        </OpenFormDialog>
      ) : null}
    </>
  );
}

/** 버튼 없이 여는 창 (보드로 옮길 때, 팝오버 메뉴에서 열 때). 화면에 그리면 열리고, 저장하거나 닫으면 onClose */
export function OpenFormDialog({
  title,
  description,
  action,
  submitLabel,
  pendingLabel = "저장하는 중",
  tone = "primary",
  disabled = false,
  onClose,
  children,
}: {
  title: string;
  description?: string;
  action: (fd: FormData) => Promise<TrackingState>;
  submitLabel: string;
  pendingLabel?: string;
  tone?: "primary" | "ink";
  /** 저장 버튼을 막는다 (이유는 children에서 보여 준다) */
  disabled?: boolean;
  onClose: () => void;
  children?: (errors: Errors) => ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, run, pending] = useActionState<TrackingState | null, FormData>(async (_prev, fd) => {
    const r = await action(fd);
    if (r.ok) onClose();
    return r;
  }, null);

  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="form-dialog-title"
      // close 이벤트는 늦게 온다. 그 사이 다시 열렸으면(개발 모드의 effect 두 번 실행) 닫지 않는다
      onClose={() => {
        if (!ref.current?.open) onClose();
      }}
      className="m-auto max-h-[calc(100dvh-32px)] w-[min(560px,calc(100vw-32px))] overflow-y-auto rounded-xl border border-line bg-surface p-0 text-left text-ink shadow-card backdrop:bg-[rgba(25,28,36,0.32)]"
    >
      <form action={run} onSubmit={submitWith(run)} className="flex flex-col gap-5 p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id="form-dialog-title" className="m-0 text-[20px] leading-[1.4] font-bold">
              {title}
            </h2>
            {description ? <p className="m-0 text-[13px] leading-[1.6] text-ink-3">{description}</p> : null}
          </div>
          <button type="button" onClick={onClose} aria-label="닫기" className="flex size-11 flex-none items-center justify-center rounded-full text-ink-3 hover:bg-surface-subtle md:size-9">
            <X size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
        {children?.(state?.errors ?? {})}
        {state && !state.ok && state.message ? (
          <p role="alert" className="m-0 text-[13px] text-urgent-text">
            {state.message}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={buttonClass("soft", "md")}>
            취소
          </button>
          <button type="submit" disabled={pending || disabled} className={buttonClass(tone, "md")}>
            {pending ? pendingLabel : submitLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
