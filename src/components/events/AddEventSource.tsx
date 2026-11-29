"use client";

import { useActionState } from "react";
import { Plus } from "lucide-react";
import { addEventSource, type EventSourceState } from "@/app/(app)/events/sources/actions";
import { Field, FormMessage, TextInput } from "@/components/form/fields";
import { submitWith } from "@/components/form/useFormAction";
import { buttonClass } from "@/components/ui/Button";

/** 매일 확인할 행사 모음 등록. 주소는 "행사 모음"에서 찾은 뒤 넘어오면 채워져 있다 */
export function AddEventSource({ url }: { url: string }) {
  const [state, action, pending] = useActionState<EventSourceState, FormData>(addEventSource, null);
  const e = state?.errors ?? {};
  return (
    <form action={action} onSubmit={submitWith(action)} className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-6 md:p-8">
      <div className="grid grid-cols-1 gap-5 md:grid-cols-[1fr_240px]">
        <Field label="행사 목록 주소" name="url" error={e.url} help="여러 행사가 바로 보이는 페이지 (예: https://luma.com/seoul)">
          <TextInput name="url" type="url" defaultValue={url} placeholder="https://" required invalid={!!e.url} aria-describedby={e.url ? "url-error" : "url-help"} />
        </Field>
        <Field label="이름" name="name" help="비워 두면 페이지 제목으로">
          <TextInput name="name" maxLength={80} placeholder="루마 서울" />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={buttonClass("primary", "md", "w-full md:w-auto")}>
          <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
          {pending ? "페이지 여는 중" : "매일 확인하기"}
        </button>
        {state && !state.errors ? <FormMessage state={state} /> : null}
      </div>
    </form>
  );
}
