"use client";

import { useActionState } from "react";
import Link from "next/link";
import { beginApplying, type TrackingState } from "@/app/(app)/history/actions";
import { Field, TextInput } from "@/components/form/fields";
import { submitWith } from "@/components/form/useFormAction";
import { buttonClass } from "@/components/ui/Button";

/** 지원 중으로 시작. picked가 있으면 그 공고를, 없으면 공고명·기관·마감일·신청 주소부터 */
export function ApplyingStartForm({
  picked,
  initialTitle,
}: {
  picked: {
    id: string;
    title: string;
    organization: string | null;
    deadline: string | null;
  } | null;
  initialTitle: string;
}) {
  const [state, action, pending] = useActionState<TrackingState | null, FormData>((_prev, fd) => beginApplying(picked?.id ?? null, fd), null);
  const e = state?.errors ?? {};
  return (
    <form action={action} onSubmit={submitWith(action)} className="flex flex-col gap-6 rounded-xl border border-line bg-surface p-6 md:p-8">
      {picked ? (
        <div className="flex flex-col gap-1">
          <h2 className="m-0 text-[20px] leading-[1.4] font-bold break-words">{picked.title}</h2>
          <p className="m-0 text-[14px] text-ink-3">{[picked.organization, picked.deadline ? `${picked.deadline} 마감` : null].filter(Boolean).join(" · ")}</p>
        </div>
      ) : (
        <h2 className="m-0 text-[20px] leading-[1.4] font-bold">직접 입력하기</h2>
      )}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {picked ? null : (
          <>
            <Field label="공고명" name="title" error={e.title} wide>
              <TextInput name="title" required maxLength={300} defaultValue={initialTitle} invalid={!!e.title} />
            </Field>
            <Field label="기관" name="organization" error={e.organization}>
              <TextInput name="organization" required maxLength={300} invalid={!!e.organization} />
            </Field>
            <Field label="접수 마감일" name="applyEnd" help="모르면 비워 두세요" error={e.applyEnd}>
              <TextInput name="applyEnd" type="date" invalid={!!e.applyEnd} />
            </Field>
            <Field label="신청 페이지 주소" name="url" help="로그인해야 열리는 주소도 괜찮아요" error={e.url} wide>
              <TextInput name="url" type="url" placeholder="https://" invalid={!!e.url} />
            </Field>
          </>
        )}
        <Field label="신청 방법" name="submitMethod" help="선택" error={e.submitMethod}>
          <TextInput name="submitMethod" maxLength={200} placeholder="예: 온라인 신청, 이메일" />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={buttonClass("primary", "md", "w-full md:w-auto")}>
          {pending ? "저장하는 중" : "지원 중으로 저장"}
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
