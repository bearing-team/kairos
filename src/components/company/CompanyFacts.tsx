"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { deleteFact, saveFact, type FormState } from "@/app/(app)/company/actions";
import { Field, FormMessage, Select, TextInput } from "@/components/form/fields";
import { buttonClass } from "@/components/ui/Button";
import { submitWith } from "@/components/form/useFormAction";
import { ConfirmDelete } from "@/components/company/ConfirmDelete";
import { FACT_KIND_INFO, FACT_KINDS, groupFacts, type FactKind } from "@/lib/companyProfile";

export type FactRow = { id: string; kind: FactKind; label: string; value: string; asOf: string | null; note: string | null; updatedText: string };

/** 실적·재무: 신청서의 재무·인력·실적 칸을 채울 확인된 사실. 넣은 글자 그대로 초안·점수의 근거가 된다 */
export function CompanyFacts({ facts }: { facts: FactRow[] }) {
  const groups = groupFacts(facts);
  return (
    <div className="flex flex-col gap-5">
      <p className="m-0 max-w-[720px] text-[14px] leading-[1.7] text-ink-2">
        사업계획서의 재무·인력·수행 실적 칸에 쓸 <b>확인된 사실</b>을 한 줄씩 넣어요. 넣은 글자 그대로 초안과 적합도 점수의 근거가 되고, 여기 없는 숫자·실적은 초안에 【확인 필요】로 남아요.
      </p>

      {groups.length === 0 ? (
        <section className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-6 md:p-8">
          <h2 className="m-0 text-[17px] leading-[1.45] font-bold">아직 넣은 실적·재무가 없어요</h2>
          <p className="m-0 text-[14px] leading-[1.7] text-ink-3">
            예: 재무 · 매출액 · 3억 2천만 원 · 2025년 결산 / 인력 · 연구 인력 · 3명 / 지식재산 · 특허 등록 · 제10-0000000호
          </p>
        </section>
      ) : (
        groups.map((g) => (
          <section key={g.kind} aria-labelledby={`facts-${g.kind}`} className="overflow-hidden rounded-xl border border-line bg-surface">
            <h2 id={`facts-${g.kind}`} className="m-0 flex items-baseline gap-2 border-b border-line px-5 py-4 text-[17px] font-bold md:px-6">
              {FACT_KIND_INFO[g.kind].label}
              <span className="text-[13px] font-medium text-ink-3">{g.facts.length}줄</span>
            </h2>
            <ul className="m-0 list-none p-0">
              {g.facts.map((f) => (
                <FactItem key={`${f.id}:${f.updatedText}`} fact={f} />
              ))}
            </ul>
          </section>
        ))
      )}

      <section aria-labelledby="fact-add" className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-6 md:p-8">
        <h2 id="fact-add" className="m-0 text-[17px] leading-[1.45] font-bold">
          한 줄 추가
        </h2>
        <FactForm id={null} />
      </section>
    </div>
  );
}

function FactItem({ fact }: { fact: FactRow }) {
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <li className="border-b border-line px-5 py-5 last:border-b-0 md:px-6">
        <FactForm id={fact.id} values={fact} onDone={() => setEditing(false)} />
      </li>
    );
  return (
    <li className="flex items-start gap-3 border-b border-line px-5 py-4 last:border-b-0 md:px-6">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="m-0 text-[15px] leading-[1.6] break-words">
          <span className="font-semibold text-ink">{fact.label}</span>
          <span className="text-ink-3"> · </span>
          <span className="text-ink">{fact.value}</span>
        </p>
        <p className="m-0 text-[13px] leading-[1.5] text-ink-3">
          {[fact.asOf ? `기준 ${fact.asOf}` : "기준 시점 없음", fact.note, fact.updatedText].filter(Boolean).join(" · ")}
        </p>
      </div>
      <div className="flex flex-none items-start gap-1">
        <button
          type="button"
          onClick={() => setEditing(true)}
          aria-label={`${fact.label} 고치기`}
          className="flex size-11 items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-surface-subtle hover:text-ink"
        >
          <Pencil size={16} strokeWidth={2} aria-hidden="true" />
        </button>
        <ConfirmDelete
          action={() => deleteFact(fact.id)}
          confirm={`'${fact.label}: ${fact.value}' 줄을 지울까요? 다음 초안부터 이 사실을 근거로 쓰지 않아요.`}
          label={`${fact.label} 지우기`}
          className="flex size-11 items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-surface-subtle hover:text-urgent-text disabled:opacity-45"
        >
          <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
        </ConfirmDelete>
      </div>
    </li>
  );
}

function FactForm({ id, values, onDone }: { id: string | null; values?: FactRow; onDone?: () => void }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveFact.bind(null, id), null);
  const [kind, setKind] = useState<string>(values?.kind ?? "");
  const formRef = useRef<HTMLFormElement>(null);
  const e = state?.errors ?? {};
  const p = id ? `fact-${id}-` : "fact-new-"; // 같은 화면에 폼이 여러 개라 id가 겹치지 않게
  const info = kind in FACT_KIND_INFO ? FACT_KIND_INFO[kind as FactKind] : null;

  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state?.ok && !onDone) setKind("");
  }
  useEffect(() => {
    if (!state?.ok) return;
    if (onDone) onDone();
    else formRef.current?.reset();
  }, [state, onDone]);

  return (
    <form ref={formRef} action={action} onSubmit={submitWith(action)} className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-5 md:grid-cols-[180px_1fr_1.4fr]">
        <Field label="종류" name={`${p}kind`} help={info?.help} error={e.kind}>
          <Select
            id={`${p}kind`}
            name="kind"
            value={kind}
            onChange={(ev) => setKind(ev.target.value)}
            placeholder="종류 선택"
            aria-invalid={!!e.kind || undefined}
            options={FACT_KINDS.map((k) => ({ value: k, label: FACT_KIND_INFO[k].label }))}
          />
        </Field>
        <Field label="항목" name={`${p}label`} help={info?.examples.length ? `예: ${info.examples.slice(0, 3).join(", ")}` : undefined} error={e.label}>
          <TextInput id={`${p}label`} name="label" list={info ? `${p}examples` : undefined} defaultValue={values?.label} maxLength={60} required invalid={!!e.label} />
          {info ? (
            <datalist id={`${p}examples`}>
              {info.examples.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
          ) : null}
        </Field>
        <Field label="값" name={`${p}value`} help="증빙에 적힌 그대로 (예: 3억 2천만 원, 제10-1234567호 등록)" error={e.value}>
          <TextInput id={`${p}value`} name="value" defaultValue={values?.value} maxLength={500} required invalid={!!e.value} />
        </Field>
        <Field label="기준 시점" name={`${p}asOf`} help="예: 2025년 결산, 2026년 11월 (선택)" error={e.asOf}>
          <TextInput id={`${p}asOf`} name="asOf" defaultValue={values?.asOf ?? ""} maxLength={40} invalid={!!e.asOf} />
        </Field>
        <div className="md:col-span-2">
          <Field label="출처·메모" name={`${p}note`} help="예: 재무제표, 특허청 등록원부 (선택)" error={e.note}>
            <TextInput id={`${p}note`} name="note" defaultValue={values?.note ?? ""} maxLength={200} invalid={!!e.note} />
          </Field>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={buttonClass(id ? "primary" : "soft", "md", "w-full md:w-auto")}>
          {pending ? "저장하는 중" : id ? "고친 내용 저장하기" : "실적·재무 추가하기"}
        </button>
        {onDone ? (
          <button type="button" onClick={onDone} className="h-11 px-2 text-[14px] font-semibold text-ink-2 hover:text-ink">
            취소
          </button>
        ) : null}
        <FormMessage state={state} />
      </div>
    </form>
  );
}
