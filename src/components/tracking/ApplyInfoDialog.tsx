"use client";

import { saveApplying } from "@/app/(app)/history/actions";
import { Field, Select, TextInput } from "@/components/form/fields";
import { FormDialog } from "./FormDialog";
import { memberName, type Member } from "./SubmissionFields";
import { quietButton } from "./TrackingControls";

export type ApplyInfoValues = {
  submitMethod: string;
  agencyContact: string;
  ownerId: string;
  applyEnd: string;
  url: string;
};

/** 지원 중의 신청 정보 고치기. own(직접 넣은 공고)이면 마감일·신청 주소도 */
export function ApplyInfoDialog({ applicationId, own, values: v, members }: { applicationId: string; own: boolean; values: ApplyInfoValues; members: Member[] }) {
  return (
    <FormDialog trigger="고치기" triggerClass={quietButton} triggerLabel="신청 정보 고치기" title="신청 정보" action={saveApplying.bind(null, applicationId, own)} submitLabel="저장">
      {(e) => (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {own ? (
            <>
              <Field label="접수 마감일" name="applyEnd" help="모르면 비워 두세요" error={e.applyEnd}>
                <TextInput name="applyEnd" type="date" defaultValue={v.applyEnd} invalid={!!e.applyEnd} />
              </Field>
              <Field label="신청 페이지 주소" name="url" error={e.url}>
                <TextInput name="url" type="url" placeholder="https://" defaultValue={v.url} invalid={!!e.url} />
              </Field>
            </>
          ) : null}
          <Field label="신청 방법" name="submitMethod" error={e.submitMethod}>
            <TextInput name="submitMethod" maxLength={200} defaultValue={v.submitMethod} placeholder="예: 온라인 신청, 이메일" />
          </Field>
          <Field label="담당" name="ownerId" error={e.ownerId}>
            <Select
              name="ownerId"
              defaultValue={v.ownerId}
              placeholder="담당 없음"
              options={members.map((m) => ({
                value: m.id,
                label: memberName(m),
              }))}
            />
          </Field>
          <Field label="기관 문의처" name="agencyContact" help="담당 부서, 전화번호, 이메일" error={e.agencyContact} wide>
            <TextInput name="agencyContact" maxLength={500} defaultValue={v.agencyContact} />
          </Field>
        </div>
      )}
    </FormDialog>
  );
}
