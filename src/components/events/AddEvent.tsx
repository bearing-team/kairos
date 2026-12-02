"use client";

import { useActionState } from "react";
import { CalendarSearch } from "lucide-react";
import { readEvent, type ReadEventState } from "@/app/(app)/events/actions";
import { Field, TextArea, TextInput } from "@/components/form/fields";
import { buttonClass } from "@/components/ui/Button";
import { submitWith } from "@/components/form/useFormAction";
import { EventForm, type EventFormValues } from "./EventForm";

type Result = Extract<ReadEventState, { ok: true }>["result"];

function toValues({ url, sourceText, fields: f }: Result): EventFormValues {
  return {
    title: f.title ?? "",
    organizer: f.organizer ?? "",
    startDate: f.startDate ?? "",
    endDate: f.endDate ?? "",
    dateText: f.dateText ?? "",
    venue: f.venue ?? "",
    region: f.region ?? "",
    target: f.target ?? "",
    summary: f.summary ?? "",
    url: url ?? "",
    checks: f.checks.join("\n"),
    sourceText: sourceText ?? "",
    options: f.options.map((o) => ({ id: null, kind: o.kind, label: o.label, applyEnd: o.applyEnd ?? "", applyText: o.applyText ?? "", applyUrl: o.applyUrl ?? "", note: o.note ?? "" })),
  };
}

export function AddEvent() {
  const [state, action, reading] = useActionState<ReadEventState, FormData>(readEvent, null);
  return (
    <div className="flex flex-col gap-5">
      <form action={action} onSubmit={submitWith(action)} className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-6 md:p-8">
        <Field label="행사 주소" name="url" help="행사 홈페이지 주소예요. 안내문만 있으면 비워 두세요">
          <TextInput name="url" type="url" placeholder="https://" />
        </Field>
        <Field label="안내문" name="notice" help="메일·카톡으로 받은 내용을 그대로 붙여 넣으세요. 주소와 함께 넣으면 서로 빠진 내용을 채워요">
          <TextArea name="notice" rows={8} maxLength={40000} />
        </Field>
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" disabled={reading} className={buttonClass(state?.ok ? "soft" : "primary", "md", "w-full md:w-auto")}>
            <CalendarSearch size={16} strokeWidth={2.2} aria-hidden="true" />
            {reading ? "읽는 중" : "행사 읽어오기"}
          </button>
          {state && !state.ok ? (
            <p role="alert" className="m-0 text-[13px] text-urgent-text">
              {state.message}
            </p>
          ) : null}
        </div>
      </form>
      {state?.ok ? (
        <EventForm
          key={state.key}
          target={null}
          values={toValues(state.result)}
          title="내용 확인"
          notes={[...state.result.notes, state.result.isEvent === null ? "빈 칸을 채운 뒤 저장해 주세요." : "읽은 내용이에요. 틀린 곳을 고친 뒤 저장해 주세요."]}
        />
      ) : null}
    </div>
  );
}
