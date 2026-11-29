"use client";

import { submitDone } from "@/app/(app)/history/actions";
import { FormDialog } from "./FormDialog";
import { SubmissionFields, type Member } from "./SubmissionFields";

/** "제출 완료로 표시": 제출 정보를 확인하고 지원 현황 상세로 간다 */
export function SubmitDialog({ applicationId, members, meId, today, className }: { applicationId: string; members: Member[]; meId: string; today: string; className: string }) {
  return (
    <FormDialog
      trigger="제출 완료로 표시"
      triggerClass={className}
      title="제출 기록"
      description="실제로 낸 날짜를 확인해 주세요. 나머지는 나중에 지원 현황에서 채워도 돼요."
      action={submitDone.bind(null, applicationId)}
      submitLabel="제출 완료로 저장"
    >
      {(errors) => <SubmissionFields values={{ submittedAt: today, submittedById: meId, submitMethod: "", receiptNo: "", agencyContact: "" }} members={members} today={today} errors={errors} />}
    </FormDialog>
  );
}
