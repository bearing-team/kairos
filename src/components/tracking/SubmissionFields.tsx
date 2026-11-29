import { Field, Select, TextInput } from "@/components/form/fields";

export type Member = { id: string; name: string | null; email: string | null };
export type SubmissionValues = { submittedAt: string; submittedById: string; submitMethod: string; receiptNo: string; agencyContact: string };

export const memberName = (m: { name: string | null; email: string | null }) => m.name ?? m.email ?? "구성원";

/** 제출 정보 칸. 제출일만 필수. today는 KST 오늘 */
export function SubmissionFields({ values: v, members, today, errors: e }: { values: SubmissionValues; members: Member[]; today: string; errors: Record<string, string> }) {
  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
      <Field label="제출일" name="submittedAt" error={e.submittedAt}>
        <TextInput name="submittedAt" type="date" required max={today} defaultValue={v.submittedAt} invalid={!!e.submittedAt} />
      </Field>
      <Field label="제출한 사람" name="submittedById" error={e.submittedById}>
        <Select name="submittedById" defaultValue={v.submittedById} options={members.map((m) => ({ value: m.id, label: memberName(m) }))} />
      </Field>
      <Field label="제출 방법" name="submitMethod" error={e.submitMethod}>
        <TextInput name="submitMethod" defaultValue={v.submitMethod} placeholder="예: K-Startup, 이메일" />
      </Field>
      <Field label="접수번호" name="receiptNo" error={e.receiptNo}>
        <TextInput name="receiptNo" defaultValue={v.receiptNo} />
      </Field>
      <Field label="기관 문의처" name="agencyContact" help="담당 부서, 전화번호, 이메일" error={e.agencyContact} wide>
        <TextInput name="agencyContact" defaultValue={v.agencyContact} />
      </Field>
    </div>
  );
}
