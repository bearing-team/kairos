"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { saveEvent, type SaveEventState } from "@/app/(app)/events/actions";
import { Field, Select, TextArea, TextInput } from "@/components/form/fields";
import { buttonClass } from "@/components/ui/Button";
import { submitWith } from "@/components/form/useFormAction";
import { REGIONS } from "@/lib/company";
import { EVENT_OPTION_KINDS, EVENT_OPTION_LABEL, type EventOptionKind } from "@/lib/events";

export type EventFormOption = { id: string | null; kind: EventOptionKind; label: string; applyEnd: string; applyText: string; applyUrl: string; note: string };
export type EventFormValues = {
  title: string;
  organizer: string;
  startDate: string;
  endDate: string;
  dateText: string;
  venue: string;
  region: string;
  target: string;
  summary: string;
  url: string;
  checks: string;
  sourceText: string;
  options: EventFormOption[];
};

const KIND_OPTIONS = EVENT_OPTION_KINDS.map((k) => ({ value: k, label: EVENT_OPTION_LABEL[k] }));
const REGION_OPTIONS = REGIONS.map((r) => ({ value: r, label: r }));

/**
 * 행사 확인·고치기 폼. target이 있으면 고치기.
 * 화면 상태가 보존되므로(Activity) 쓰는 쪽에서 내용이 바뀌면 달라지는 key를 준다
 */
export function EventForm({ target, values: v, title, notes }: { target: { id: string; version: number } | null; values: EventFormValues; title: string; notes: string[] }) {
  const [state, action, pending] = useActionState<SaveEventState, FormData>(saveEvent.bind(null, target), null);
  const [rows, setRows] = useState(() => v.options.map((o, i) => ({ ...o, key: i })));
  const [nextKey, setNextKey] = useState(v.options.length);
  const e = state?.errors ?? {};

  const set = (key: number, patch: Partial<EventFormOption>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const add = () => {
    setRows((rs) => [...rs, { key: nextKey, id: null, kind: "visit", label: "", applyEnd: "", applyText: "", applyUrl: "", note: "" }]);
    setNextKey((k) => k + 1);
  };

  return (
    <form action={action} onSubmit={submitWith(action)} className="flex flex-col gap-6 rounded-xl border border-line bg-surface p-6 md:p-8">
      <div className="flex flex-col gap-1">
        <h2 className="m-0 text-[20px] leading-[1.4] font-bold">{title}</h2>
        {notes.map((n) => (
          <p key={n} className="m-0 text-[14px] leading-[1.7] text-ink-3">
            {n}
          </p>
        ))}
      </div>
      <input type="hidden" name="sourceText" value={v.sourceText} />
      <input type="hidden" name="options" value={JSON.stringify(rows.map(({ key: _key, ...o }) => o))} />

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <Field label="행사명" name="title" error={e.title} wide>
          <TextInput name="title" defaultValue={v.title} required invalid={!!e.title} />
        </Field>
        <Field label="시작일" name="startDate" error={e.startDate}>
          <TextInput name="startDate" type="date" defaultValue={v.startDate} invalid={!!e.startDate} />
        </Field>
        <Field label="마지막 날" name="endDate" help="하루 행사면 비워 두세요" error={e.endDate}>
          <TextInput name="endDate" type="date" defaultValue={v.endDate} invalid={!!e.endDate} />
        </Field>
        <Field label="일시 원문" name="dateText" help="시간까지 적어 두면 좋아요" error={e.dateText}>
          <TextInput name="dateText" defaultValue={v.dateText} />
        </Field>
        <Field label="주최·주관" name="organizer" error={e.organizer}>
          <TextInput name="organizer" defaultValue={v.organizer} />
        </Field>
        <Field label="장소" name="venue" error={e.venue}>
          <TextInput name="venue" defaultValue={v.venue} />
        </Field>
        <Field label="지역" name="region" error={e.region}>
          <Select name="region" options={REGION_OPTIONS} defaultValue={v.region} placeholder="모름·온라인" />
        </Field>
        <Field label="행사 페이지" name="url" error={e.url} wide>
          <TextInput name="url" type="url" defaultValue={v.url} invalid={!!e.url} />
        </Field>
        <Field label="참가 대상" name="target" error={e.target} wide>
          <TextArea name="target" defaultValue={v.target} rows={2} />
        </Field>
        <Field label="소개" name="summary" error={e.summary} wide>
          <TextArea name="summary" defaultValue={v.summary} rows={5} />
        </Field>
        <Field label="확인할 점" name="checks" help="한 줄에 하나씩" error={e.checks} wide>
          <TextArea name="checks" defaultValue={v.checks} rows={3} />
        </Field>
      </div>

      <section aria-labelledby="options-title" className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h3 id="options-title" className="m-0 text-[15px] font-bold">
            참가 방식
          </h3>
          <p className="m-0 text-[13px] text-ink-3">신청 마감이 안내에 없으면 비워 두세요. 행사 화면에서 확인 필요로 알려 줘요.</p>
        </div>
        {rows.map((o, i) => {
          const n = (f: string) => `option-${o.key}-${f}`;
          return (
            <fieldset key={o.key} className="m-0 grid min-w-0 grid-cols-1 gap-4 rounded-lg border-0 bg-surface-subtle p-4 md:grid-cols-2">
              <legend className="sr-only">참가 방식 {i + 1}</legend>
              <Field label="이름" name={n("label")}>
                <TextInput id={n("label")} value={o.label} required onChange={(ev) => set(o.key, { label: ev.target.value })} placeholder="예: 쇼케이스 부스" />
              </Field>
              <Field label="종류" name={n("kind")}>
                <select
                  id={n("kind")}
                  value={o.kind}
                  onChange={(ev) => set(o.key, { kind: ev.target.value as EventOptionKind })}
                  className="h-11 w-full rounded-md border border-line-strong bg-surface px-4 text-[14px] outline-none focus:border-accent"
                >
                  {KIND_OPTIONS.map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="신청 마감일" name={n("end")}>
                <TextInput id={n("end")} type="date" value={o.applyEnd} onChange={(ev) => set(o.key, { applyEnd: ev.target.value })} />
              </Field>
              <Field label="마감 원문" name={n("text")}>
                <TextInput id={n("text")} value={o.applyText} onChange={(ev) => set(o.key, { applyText: ev.target.value })} placeholder="예: 선착순" />
              </Field>
              <Field label="신청 주소" name={n("url")} wide>
                <TextInput id={n("url")} type="url" value={o.applyUrl} onChange={(ev) => set(o.key, { applyUrl: ev.target.value })} placeholder="https://" />
              </Field>
              <Field label="조건·비용" name={n("note")} wide>
                <TextInput id={n("note")} value={o.note} onChange={(ev) => set(o.key, { note: ev.target.value })} />
              </Field>
              <button
                type="button"
                onClick={() => setRows((rs) => rs.filter((r) => r.key !== o.key))}
                className="inline-flex h-9 w-fit items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-ink-2 hover:bg-surface-sunken md:col-span-2"
              >
                <Trash2 size={14} strokeWidth={2.2} aria-hidden="true" />이 방식 빼기
              </button>
            </fieldset>
          );
        })}
        {e.options ? (
          <p role="alert" className="m-0 text-[13px] text-urgent-text">
            {e.options}
          </p>
        ) : null}
        {rows.length < 10 ? (
          <button type="button" onClick={add} className={buttonClass("soft", "sm", "w-fit")}>
            <Plus size={14} strokeWidth={2.2} aria-hidden="true" />
            참가 방식 추가
          </button>
        ) : null}
      </section>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={buttonClass("primary", "md", "w-full md:w-auto")}>
          {pending ? "저장하는 중" : "행사 저장하기"}
        </button>
        {target ? (
          <Link href={`/events/${target.id}`} className={buttonClass("soft", "md", "w-full md:w-auto")}>
            취소
          </Link>
        ) : null}
        {state ? (
          <p role="alert" className="m-0 text-[13px] text-urgent-text">
            {state.message}
            {state.existingId ? (
              <>
                {" "}
                <Link href={`/events/${state.existingId}`} className="font-semibold underline underline-offset-2">
                  그 행사 보기
                </Link>
              </>
            ) : null}
          </p>
        ) : null}
      </div>
    </form>
  );
}
