"use client";

import { useState } from "react";
import { submitDone } from "@/app/(app)/history/actions";
import { SubmitCheck, useSubmitCheck } from "@/components/review/SubmitCheck";
import { UnsavedNotice, useHasUnsaved } from "@/components/review/Unsaved";
import { OpenFormDialog } from "./FormDialog";
import { SubmissionFields, type Member } from "./SubmissionFields";

export type SubmitProps = { applicationId: string; members: Member[]; meId: string; today: string; /** 지원 중에 적어 둔 신청 방법·문의처로 시작 */ method?: string; contact?: string };

/** "제출 완료로 표시": 제출 전 확인과 제출 정보를 저장하고 지원 현황 상세로 간다 */
export function SubmitDialog({ className, ...props }: SubmitProps & { className: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        제출 완료로 표시
      </button>
      {open ? <OpenSubmitDialog {...props} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** 열린 창만 (초안 화면의 더 보기 메뉴에서) */
export function OpenSubmitDialog({ applicationId, members, meId, today, method = "", contact = "", onClose }: SubmitProps & { onClose: () => void }) {
  const check = useSubmitCheck(applicationId);
  const unsaved = useHasUnsaved();
  return (
    <OpenFormDialog
      title="제출 기록"
      description="실제로 낸 날짜를 확인해 주세요. 나머지는 나중에 지원 현황에서 채워도 돼요."
      action={submitDone.bind(null, applicationId)}
      submitLabel="제출 완료로 저장"
      disabled={!check || unsaved}
      onClose={onClose}
    >
      {(errors) => (
        <>
          <UnsavedNotice />
          <SubmitCheck data={check} />
          <SubmissionFields values={{ submittedAt: today, submittedById: meId, submitMethod: method, receiptNo: "", agencyContact: contact }} members={members} today={today} errors={errors} />
        </>
      )}
    </OpenFormDialog>
  );
}
