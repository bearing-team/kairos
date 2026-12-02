"use client";

import { useActionState, useState } from "react";
import { startDraft, generateMissing, retryDraft, type DraftActionState } from "@/app/(app)/applications/draft-actions";
import { OpenFormDialog } from "@/components/tracking/FormDialog";
import { UnsavedNotice } from "@/components/review/Unsaved";

export function StartDraftButton({ applicationId, label, className }: { applicationId: string; label: string; className: string }) {
  const [state, action, pending] = useActionState<DraftActionState, FormData>(startDraft.bind(null, applicationId), null);
  return (
    <form action={action} className="flex flex-col gap-1">
      <button type="submit" disabled={pending} className={className}>
        {pending ? "시작하는 중" : label}
      </button>
      {state && !state.ok ? (
        <p role="alert" className="m-0 text-[12px] text-urgent-text">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

export function GenerateMissingButton({ draftId, label, className }: { draftId: string; label: string; className: string }) {
  return <DraftActionButton action={generateMissing.bind(null, draftId)} label={label} className={className} />;
}

/** 준비 단계에서 실패한 초안을 같은 버전으로 다시 */
export function RetryDraftButton({ draftId, className }: { draftId: string; className: string }) {
  return <DraftActionButton action={retryDraft.bind(null, draftId)} label="다시 시도" className={className} />;
}

function DraftActionButton({ action: run, label, className }: { action: (prev: DraftActionState) => Promise<DraftActionState>; label: string; className: string }) {
  const [state, action, pending] = useActionState<DraftActionState, FormData>(run, null);
  return (
    <form action={action} className="flex flex-col gap-1">
      <button type="submit" disabled={pending} className={className}>
        {pending ? "시작하는 중" : label}
      </button>
      {state && !state.ok ? (
        <p role="alert" className="m-0 text-[12px] text-urgent-text">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

/** 리뷰 중에 새로 만들면 리뷰를 다시 받아야 하므로 먼저 확인한다 */
export function RestartDraftButton({ applicationId, pending, className }: { applicationId: string; pending: number; className: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        초안 새로 만들기
      </button>
      {open ? (
        <OpenFormDialog
          title="초안을 새로 만들까요?"
          description={`${pending ? `답하지 않은 리뷰 ${pending}개가 취소되고, ` : ""}새 초안은 다시 리뷰를 받아야 해요. 지금 초안과 코멘트는 이전 버전에 남아요.`}
          action={async () => (await startDraft(applicationId, null)) ?? { ok: true }}
          submitLabel="새로 만들기"
          pendingLabel="시작하는 중"
          onClose={() => setOpen(false)}
        >
          {() => <UnsavedNotice />}
        </OpenFormDialog>
      ) : null}
    </>
  );
}
