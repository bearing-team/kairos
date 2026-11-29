"use client";

import { useActionState } from "react";
import Link from "next/link";
import { recordPast, type TrackingState } from "@/app/(app)/history/actions";
import { Field, TextInput } from "@/components/form/fields";
import { submitWith } from "@/components/form/useFormAction";
import { buttonClass } from "@/components/ui/Button";
import { SubmissionFields, type Member } from "./SubmissionFields";

/** 이미 낸 지원 기록. picked가 있으면 그 공고에, 없으면 공고명부터 입력 */
export function PastSubmissionForm({ picked, initialTitle, members, meId, today }: { picked: { id: string; title: string; organization: string | null } | null; initialTitle: string; members: Member[]; meId: string; today: string }) {
  const [state, action, pending] = useActionState<TrackingState | null, FormData>((_prev, fd) => recordPast(picked?.id ?? null, fd), null);
  const e = state?.errors ?? {};
  return (
    <form action={action} onSubmit={submitWith(action)} className="flex flex-col gap-6 rounded-xl border border-line bg-surface p-6 md:p-8">
      {picked ? (
        <div className="flex flex-col gap-1">
          <h2 className="m-0 text-[20px] leading-[1.4] font-bold break-words">{picked.title}</h2>
          {picked.organization ? <p className="m-0 text-[14px] text-ink-3">{picked.organization}</p> : null}
        </div>
      ) : (
        <>
          <h2 className="m-0 text-[20px] leading-[1.4] font-bold">직접 입력하기</h2>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <Field label="공고명" name="title" error={e.title} wide>
              <TextInput name="title" required maxLength={300} defaultValue={initialTitle} invalid={!!e.title} />
            </Field>
            <Field label="기관" name="organization" error={e.organization}>
              <TextInput name="organization" required maxLength={300} invalid={!!e.organization} />
            </Field>
            <Field label="공고 주소" name="url" help="없으면 비워 두세요" error={e.url}>
              <TextInput name="url" type="url" placeholder="https://" invalid={!!e.url} />
            </Field>
          </div>
        </>
      )}
      <SubmissionFields values={{ submittedAt: "", submittedById: meId, submitMethod: "", receiptNo: "", agencyContact: "" }} members={members} today={today} errors={e} />
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={buttonClass("primary", "md", "w-full md:w-auto")}>
          {pending ? "저장하는 중" : "제출한 지원으로 저장"}
        </button>
        {state && !state.ok ? (
          <p role="alert" className="m-0 text-[13px] text-urgent-text">
            {state.message}
            {state.existingId ? (
              <>
                {" "}
                <Link href={`/history/${state.existingId}`} className="font-semibold underline underline-offset-2">
                  그 지원 보기
                </Link>
              </>
            ) : null}
          </p>
        ) : null}
      </div>
    </form>
  );
}
