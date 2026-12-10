"use client";

import { Fragment, useActionState, useState } from "react";
import Link from "next/link";
import { Check, LoaderCircle } from "lucide-react";
import { saveFormFields, type DraftActionState } from "@/app/(app)/applications/draft-actions";
import { buttonClass } from "@/components/ui/Button";
import { KairosMark } from "@/components/ui/KairosMark";
import { submitWith } from "@/components/form/useFormAction";
import { useChange } from "@/components/review/Changes";
import { useMarkUnsaved } from "@/components/review/Unsaved";
import { SectionHelpButton } from "@/components/requests/HelpRequest";
import { charCount } from "@/lib/needsCheck";
import { isWebChoice, isWebLong, webFieldLine, type WebFieldMeta } from "@/lib/autofill/webDraft";
import { BeforeAfter } from "./DiffView";
import { CommentThread, type CommentView } from "./CommentThread";

export type WebField = {
  id: string;
  order: number;
  title: string;
  content: string;
  needsCheck: string[];
  status: string;
  error: string | null;
  limitChars: number | null;
  generatedBy: string | null;
  field: WebFieldMeta;
  comments: CommentView[];
};

const ORIGIN: Record<string, { label: string; cls: string }> = {
  profile: { label: "회사 정보에서", cls: "bg-accent-soft text-accent-text" },
  human: { label: "사람이 씀", cls: "bg-surface-subtle text-ink-2" },
  ai: { label: "AI 초안", cls: "bg-accent-soft-2 text-accent-text" },
};

/** 신청 사이트 칸으로 만든 초안: 단계별로 칸을 보여 주고 고치게 한다. 사이트에는 크롬 확장으로 채운다 */
export function WebFormSheet({ draftId, fields, working, meId, live }: { draftId: string; fields: WebField[]; working: boolean; meId: string; live: boolean }) {
  const [state, action, pending] = useActionState<DraftActionState, FormData>(saveFormFields.bind(null, draftId), null);
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<DraftActionState>(null);
  if (state !== savedAt) {
    setSavedAt(state);
    if (state?.ok) setDirty(false);
  }
  useMarkUnsaved(draftId, dirty);
  const steps = [...new Set(fields.map((f) => f.field.step))];

  return (
    <form action={action} onSubmit={submitWith(action)} onChange={() => setDirty(true)} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-accent-soft px-4 py-3">
        <KairosMark size={20} ring="var(--color-accent-text)" dot="var(--color-accent-text)" />
        <p className="m-0 min-w-0 flex-1 text-[13px] leading-[1.6] text-ink-2">
          이 초안은 신청 사이트에서 <b className="text-ink">Kairos 확장</b>으로 채워요. 사이트 칸의 글자 수·보기를 그대로 지켜요.
        </p>
        <Link href="/company?tab=extension" className="text-[13px] font-semibold text-accent-text hover:text-accent-hover">
          확장 설치 방법
        </Link>
      </div>

      {steps.map((step) => {
        const list = fields.filter((f) => f.field.step === step);
        const checks = list.filter((f) => f.needsCheck.length).length;
        return (
          <section key={step} aria-label={step} className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 md:p-6">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="m-0 flex-1 text-[16px] font-semibold">{step}</h2>
              <span className="text-[13px] text-ink-3">칸 {list.length}개</span>
              {checks ? <span className="rounded-full bg-check-bg px-2 py-0.5 text-[12px] font-semibold text-check-fg">확인 필요 {checks}</span> : null}
            </div>
            <div className="flex flex-col gap-5">
              {list.map((f) => (
                <Row key={f.id} f={f} meId={meId} live={live} />
              ))}
            </div>
          </section>
        );
      })}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending || working} className={buttonClass("primary", "md", "w-full md:w-auto")}>
          {pending ? "저장하는 중" : "저장하기"}
        </button>
        {state ? (
          <span role="status" className={`text-[13px] ${state.ok ? "text-ink-3" : "text-urgent-text"}`}>
            {state.message}
          </span>
        ) : (
          <span className="text-[13px] text-ink-3">저장한 값이 확장 패널에 나와요</span>
        )}
      </div>
    </form>
  );
}

function Row({ f, meId, live }: { f: WebField; meId: string; live: boolean }) {
  const meta = f.field;
  const name = `f:${f.id}`;
  const generating = f.status === "generating";
  const { hidden, before } = useChange(f.id);
  const choice = isWebChoice(meta) && meta.levels <= 1 && meta.options.length > 0;
  const long = isWebLong(meta, f.limitChars);
  const [count, setCount] = useState(charCount(f.content));
  const [shown, setShown] = useState(f.content);
  if (shown !== f.content) {
    // 다른 사람이 저장한 값으로 입력 칸을 다시 그릴 때 글자 수도 맞춘다
    setShown(f.content);
    setCount(charCount(f.content));
  }
  const over = !!f.limitChars && count > f.limitChars;
  const origin = f.content && f.generatedBy ? ORIGIN[f.generatedBy] : null;
  const input = "w-full min-w-0 rounded-lg border bg-surface px-3 text-[14px] text-ink placeholder:text-ink-disabled focus:border-accent focus:outline-none";
  const border = f.needsCheck.length && !f.content ? "border-line bg-check-bg" : "border-line";

  return (
    <div id={`sec-${f.order}`} hidden={hidden} className="flex scroll-mt-8 flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[14px] font-semibold">{f.title}</span>
        <span className="flex-1 text-[12px] text-ink-3">{webFieldLine(meta, f.limitChars)}</span>
        {long && f.limitChars ? (
          <span className={`text-[12px] ${over ? "font-semibold text-urgent-text" : "text-ink-3"}`}>
            {count}/{f.limitChars}
          </span>
        ) : null}
      </div>
      <div className="flex min-w-0 items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <input type="hidden" name={`o:${f.id}`} value={f.content} />
          <Fragment key={f.content}>
            {generating ? (
              <span className="flex h-10 items-center gap-2 text-[13px] text-accent">
                <LoaderCircle size={14} strokeWidth={2.2} aria-hidden="true" className="animate-spin" />
                AI가 채우는 중이에요
              </span>
            ) : choice ? (
              <fieldset className="m-0 flex flex-wrap gap-2 border-0 p-0">
                <legend className="sr-only">{f.title}</legend>
                {meta.options.map((o) => (
                  <Choice key={o} name={name} value={o} multi={meta.multi} defaultChecked={f.content.split(", ").includes(o)} />
                ))}
              </fieldset>
            ) : long ? (
              <textarea
                name={name}
                defaultValue={f.content}
                rows={Math.min(10, Math.max(3, Math.ceil((f.limitChars ?? 300) / 120)))}
                aria-label={f.title}
                onInput={(e) => setCount(charCount(e.currentTarget.value))}
                className={`${input} ${border} resize-y py-2.5 leading-[1.7]`}
              />
            ) : (
              <input
                name={name}
                defaultValue={f.content}
                aria-label={f.title}
                placeholder={meta.levels > 1 ? `단계마다 › 로 나눠요 (예: 대분류 › 중분류 › 소분류)` : (meta.placeholder ?? "")}
                maxLength={f.limitChars ?? undefined}
                className={`${input} ${border} h-10`}
              />
            )}
          </Fragment>
          {meta.levels > 1 && !generating ? <span className="text-[12px] leading-[1.6] text-ink-3">다음 단계 보기는 앞 칸을 고른 뒤 사이트에 나타나요. 확장은 단계마다 같은 글자의 보기만 골라요.</span> : null}
          {before !== undefined ? <BeforeAfter before={before} after={f.content} /> : null}
          {f.status === "failed" ? <span className="text-[12px] text-urgent-text">{f.error ?? "채우지 못했어요"}</span> : null}
          <div className="flex flex-wrap items-center gap-2">
            {origin ? <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${origin.cls}`}>{origin.label}</span> : null}
            {!generating && f.needsCheck.length ? (
              <span className="w-fit rounded-md bg-check-bg px-2 py-0.5 text-[12px] leading-[1.6] font-semibold text-check-fg">확인 필요 · {f.needsCheck.join(" · ")}</span>
            ) : null}
          </div>
        </div>
        <SectionHelpButton sectionId={f.id} title={f.title} icon />
        <CommentThread sectionId={f.id} title={f.title} comments={f.comments} meId={meId} field current={live && !generating && !choice ? f.content : null} />
      </div>
    </div>
  );
}

function Choice({ name, value, multi, defaultChecked }: { name: string; value: string; multi: boolean; defaultChecked: boolean }) {
  return (
    <label className="group relative flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-[14px] font-medium text-ink-2 transition-colors has-[:checked]:border-transparent has-[:checked]:bg-accent-soft has-[:checked]:font-semibold has-[:checked]:text-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent">
      <input type={multi ? "checkbox" : "radio"} name={name} value={value} defaultChecked={defaultChecked} className="sr-only" />
      <Check size={14} strokeWidth={2.6} aria-hidden="true" className="hidden group-has-[:checked]:block" />
      {value}
    </label>
  );
}
