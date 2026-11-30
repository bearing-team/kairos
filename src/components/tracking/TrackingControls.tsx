"use client";

import { useActionState, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import {
  addPreset,
  changeStepState,
  changeTracking,
  removeStep,
  reorderStep,
  saveFinalResultDate,
  saveMemo,
  saveResult,
  saveSubmission,
  saveTrackingStep,
  type TrackingRef,
  type TrackingState,
} from "@/app/(app)/history/actions";
import { Field, TextArea, TextInput } from "@/components/form/fields";
import { submitWith } from "@/components/form/useFormAction";
import { buttonClass } from "@/components/ui/Button";
import { allowedStepStates, hasEvent, isEvaluation, STEP_KIND_LABEL, STEP_KINDS, type StepKind, type StepState } from "@/lib/tracking";
import { FormDialog } from "./FormDialog";
import { memberName, SubmissionFields, type Member, type SubmissionValues } from "./SubmissionFields";

export const textButton = "inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-[13px] font-semibold text-accent hover:bg-accent-soft";
export const quietButton = "inline-flex h-9 items-center gap-1 rounded-full bg-surface-subtle px-4 text-[13px] font-semibold text-ink-2 hover:bg-surface-sunken disabled:opacity-45";
const iconButton = "flex size-9 items-center justify-center rounded-full text-ink-3 hover:bg-surface-subtle hover:text-ink disabled:opacity-30";

/** 한 번 누르면 저장되는 버튼들의 공통 상태 */
function useQuick() {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<TrackingState>) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? null : (r.message ?? "저장하지 못했어요"));
    });
  return { msg, pending, run };
}

function ErrorText({ message }: { message: string | null | undefined }) {
  return message ? (
    <p role="alert" className="m-0 text-[12px] text-urgent-text">
      {message}
    </p>
  ) : null;
}

// ── 단계 ─────────────────────────────

export type StepValues = {
  id: string;
  kind: StepKind;
  label: string;
  eventDate: string;
  eventTime: string;
  eventText: string;
  place: string;
  url: string;
  resultDate: string;
  resultText: string;
  attendeeIds: string[];
  memo: string;
};

export const EMPTY_STEP: StepValues = { id: "", kind: "presentation", label: "", eventDate: "", eventTime: "", eventText: "", place: "", url: "", resultDate: "", resultText: "", attendeeIds: [], memo: "" };
const EVENT_DATE_LABEL: Record<StepKind, string> = { document: "", presentation: "발표일", site: "평가일", agreement: "협약 마감일", other: "날짜" };

export function StepDialog({ target, step, kind, members, trigger, triggerClass }: { target: TrackingRef; step?: StepValues; kind?: StepKind; members: Member[]; trigger?: string; triggerClass?: string }) {
  return (
    <FormDialog
      trigger={
        step ? (
          "고치기"
        ) : (
          <>
            <Plus size={14} strokeWidth={2.2} aria-hidden="true" />
            {trigger ?? "단계 추가"}
          </>
        )
      }
      triggerLabel={step ? `${step.label} 고치기` : undefined}
      triggerClass={triggerClass ?? textButton}
      title={step ? `${step.label} 고치기` : "단계 추가"}
      description="모르는 날짜는 비워 두세요. ‘12월 중’처럼 들은 내용은 문구로 남길 수 있어요."
      action={saveTrackingStep.bind(null, target, step?.id ?? null)}
      submitLabel="저장하기"
    >
      {(errors) => <StepFields v={step ?? { ...EMPTY_STEP, kind: kind ?? EMPTY_STEP.kind }} members={members} e={errors} />}
    </FormDialog>
  );
}

export function StepFields({ v, members, e }: { v: StepValues; members: Member[]; e: Record<string, string> }) {
  const [kind, setKind] = useState(v.kind);
  // 이름을 따로 짓지 않았으면 비워 둔다 → 종류를 바꾸면 이름도 따라 바뀐다
  const custom = v.label === STEP_KIND_LABEL[v.kind] ? "" : v.label;
  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
      <Field label="종류" name="kind">
        <select
          id="kind"
          name="kind"
          value={kind}
          onChange={(ev) => setKind(ev.target.value as StepKind)}
          className="h-11 w-full rounded-md border border-line-strong bg-surface px-4 text-[14px] outline-none focus:border-accent"
        >
          {STEP_KINDS.map((k) => (
            <option key={k} value={k}>
              {STEP_KIND_LABEL[k]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="이름" name="label" error={e.label}>
        <TextInput name="label" maxLength={100} defaultValue={custom} required={kind === "other"} placeholder={kind === "other" ? "예: 보완 서류 제출" : STEP_KIND_LABEL[kind]} invalid={!!e.label} />
      </Field>
      {hasEvent(kind) ? (
        <>
          <Field label={EVENT_DATE_LABEL[kind]} name="eventDate" error={e.eventDate}>
            <TextInput name="eventDate" type="date" defaultValue={v.eventDate} invalid={!!e.eventDate} />
          </Field>
          <Field label="시간" name="eventTime" error={e.eventTime}>
            <TextInput name="eventTime" type="time" defaultValue={v.eventTime} invalid={!!e.eventTime} />
          </Field>
          <Field label="날짜가 정해지지 않았다면" name="eventText" error={e.eventText}>
            <TextInput name="eventText" maxLength={200} defaultValue={v.eventText} placeholder="예: 12월 중" />
          </Field>
          <Field label="장소" name="place" error={e.place}>
            <TextInput name="place" maxLength={300} defaultValue={v.place} placeholder="온라인이면 온라인" />
          </Field>
        </>
      ) : null}
      {isEvaluation(kind) ? (
        <>
          <Field label="결과 발표일" name="resultDate" help="기관이 이 단계의 결과를 알리는 날" error={e.resultDate}>
            <TextInput name="resultDate" type="date" defaultValue={v.resultDate} invalid={!!e.resultDate} />
          </Field>
          <Field label="결과 발표일이 정해지지 않았다면" name="resultText" error={e.resultText}>
            <TextInput name="resultText" maxLength={200} defaultValue={v.resultText} placeholder="예: 발표 후 2주 안" />
          </Field>
        </>
      ) : null}
      <Field label="관련 주소" name="url" help="안내 페이지나 화상회의 주소" error={e.url} wide>
        <TextInput name="url" type="url" defaultValue={v.url} placeholder="https://" invalid={!!e.url} />
      </Field>
      {hasEvent(kind) && members.length ? (
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0 md:col-span-2">
          <legend className="mb-2 p-0 text-[14px] font-semibold">참석자</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            {members.map((m) => (
              <label key={m.id} className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-[14px]">
                <input type="checkbox" name="attendeeIds" value={m.id} defaultChecked={v.attendeeIds.includes(m.id)} className="size-4 accent-[var(--color-accent)]" />
                {memberName(m)}
              </label>
            ))}
          </div>
          <ErrorText message={e.attendeeIds} />
        </fieldset>
      ) : null}
      <Field label="준비할 것" name="memo" error={e.memo} wide>
        <TextArea name="memo" rows={3} maxLength={2000} defaultValue={v.memo} />
      </Field>
    </div>
  );
}

export function PresetButtons({ target }: { target: TrackingRef }) {
  const { msg, pending, run } = useQuick();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={() => run(() => addPreset(target, false))} className={buttonClass("soft", "sm")}>
          서류평가만
        </button>
        <button type="button" disabled={pending} onClick={() => run(() => addPreset(target, true))} className={buttonClass("soft", "sm")}>
          서류 + 발표평가
        </button>
      </div>
      <ErrorText message={msg} />
    </div>
  );
}

const STATE_ACTION: Record<StepState, string> = { pending: "진행 전으로 되돌리기", passed: "통과", failed: "탈락", done: "완료", canceled: "일정 취소" };

/** 단계 상태·순서·삭제. first/last는 화면에서 같은 쪽(최종 결과 앞/뒤) 안의 위치 */
export function StepActions({ target, step, state, first, last }: { target: TrackingRef; step: { id: string; kind: StepKind; label: string }; state: StepState; first: boolean; last: boolean }) {
  const { msg, pending, run } = useQuick();
  const [deleting, setDeleting] = useState(false);
  const options = state === "pending" ? allowedStepStates(step.kind).filter((s) => s !== "pending") : (["pending"] as const);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {deleting ? (
          <>
            <span className="text-[13px] font-semibold">이 단계를 지울까요? 되돌릴 수 없어요.</span>
            <button type="button" disabled={pending} onClick={() => run(() => removeStep(target, step.id))} className={buttonClass("ink", "sm")}>
              {pending ? "지우는 중" : "지우기"}
            </button>
            <button type="button" onClick={() => setDeleting(false)} className={quietButton}>
              취소
            </button>
          </>
        ) : (
          <>
            {options.map((s) => (
              <button key={s} type="button" disabled={pending} onClick={() => run(() => changeStepState(target, step.id, s))} aria-label={`${step.label}: ${STATE_ACTION[s]}`} className={quietButton}>
                {STATE_ACTION[s]}
              </button>
            ))}
            <span className="ml-auto flex">
              <button type="button" disabled={pending || first} onClick={() => run(() => reorderStep(target, step.id, "up"))} aria-label={`${step.label} 위로`} className={iconButton}>
                <ArrowUp size={16} strokeWidth={2} aria-hidden="true" />
              </button>
              <button type="button" disabled={pending || last} onClick={() => run(() => reorderStep(target, step.id, "down"))} aria-label={`${step.label} 아래로`} className={iconButton}>
                <ArrowDown size={16} strokeWidth={2} aria-hidden="true" />
              </button>
              <button type="button" disabled={pending} onClick={() => setDeleting(true)} aria-label={`${step.label} 지우기`} className={iconButton}>
                <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            </span>
          </>
        )}
      </div>
      <ErrorText message={msg} />
    </div>
  );
}

// ── 최종 결과·제출 정보 ─────────────────────────────

export function FinalDateDialog({ target, date, text }: { target: TrackingRef; date: string; text: string }) {
  return (
    <FormDialog
      trigger={date || text ? "고치기" : "발표일 넣기"}
      triggerLabel={date || text ? "최종 결과 발표일 고치기" : "최종 결과 발표일 넣기"}
      triggerClass={textButton}
      title="최종 결과 발표일"
      description="기관이 최종 결과를 알리는 날이에요. 모르면 비워 두세요."
      action={saveFinalResultDate.bind(null, target)}
      submitLabel="저장하기"
    >
      {(e) => <FinalFields date={date} text={text} e={e} />}
    </FormDialog>
  );
}

export function FinalFields({ date, text, e }: { date: string; text: string; e: Record<string, string> }) {
  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
      <Field label="발표 예정일" name="finalResultDate" error={e.finalResultDate}>
        <TextInput name="finalResultDate" type="date" defaultValue={date} invalid={!!e.finalResultDate} />
      </Field>
      <Field label="정해지지 않았다면" name="finalResultText" error={e.finalResultText}>
        <TextInput name="finalResultText" maxLength={200} defaultValue={text} placeholder="예: 1월 중" />
      </Field>
    </div>
  );
}

export function SubmissionDialog({ target, values, members, today }: { target: TrackingRef; values: SubmissionValues; members: Member[]; today: string }) {
  return (
    <FormDialog trigger="고치기" triggerLabel="제출 정보 고치기" triggerClass={textButton} title="제출 정보" action={saveSubmission.bind(null, target)} submitLabel="저장하기">
      {(e) => <SubmissionFields values={values} members={members} today={today} errors={e} />}
    </FormDialog>
  );
}

export type ResultValues = { outcome: "result_pass" | "result_fail" | ""; resultAt: string; awardText: string; resultNote: string; lessonNote: string };

/** outcome이 정해져 있으면 내용만 고친다 (결과 자체를 바꾸려면 먼저 되돌린다) */
export function ResultDialog({ target, values, today, trigger, className }: { target: TrackingRef; values: ResultValues; today: string; trigger: string; className: string }) {
  return (
    <FormDialog
      trigger={trigger}
      triggerLabel={values.outcome ? "결과와 회고 고치기" : undefined}
      triggerClass={className}
      title={values.outcome ? "결과와 회고 고치기" : "최종 결과 기록"}
      description="심사 피드백은 다음 공고의 점수를 매길 때 참고해요."
      action={saveResult.bind(null, target)}
      submitLabel="저장하기"
    >
      {(e) => <ResultFields v={values} today={today} e={e} />}
    </FormDialog>
  );
}

function ResultFields({ v, today, e }: { v: ResultValues; today: string; e: Record<string, string> }) {
  const [outcome, setOutcome] = useState(v.outcome);
  return (
    <div className="flex flex-col gap-5">
      {v.outcome ? (
        <input type="hidden" name="outcome" value={v.outcome} />
      ) : (
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="mb-2 p-0 text-[14px] font-semibold">결과</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["result_pass", "result_fail"] as const).map((o) => (
              <label
                key={o}
                className="flex h-11 cursor-pointer items-center justify-center rounded-md border border-line-strong text-[14px] font-semibold text-ink-2 has-checked:border-accent has-checked:bg-accent-soft has-checked:text-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
              >
                <input type="radio" name="outcome" value={o} required checked={outcome === o} onChange={() => setOutcome(o)} className="sr-only" />
                {o === "result_pass" ? "선정" : "미선정"}
              </label>
            ))}
          </div>
          <ErrorText message={e.outcome} />
        </fieldset>
      )}
      <Field label="결과를 받은 날" name="resultAt" error={e.resultAt}>
        <TextInput name="resultAt" type="date" required max={today} defaultValue={v.resultAt || today} invalid={!!e.resultAt} />
      </Field>
      {outcome === "result_pass" ? (
        <Field label="선정 내용" name="awardText" help="금액, 지원 항목 등" error={e.awardText}>
          <TextInput name="awardText" maxLength={1000} defaultValue={v.awardText} />
        </Field>
      ) : null}
      <Field label="심사 피드백" name="resultNote" error={e.resultNote}>
        <TextArea name="resultNote" maxLength={5000} rows={4} defaultValue={v.resultNote} placeholder="기관에서 받은 평가 의견" />
      </Field>
      <Field label="우리 회고" name="lessonNote" error={e.lessonNote}>
        <TextArea name="lessonNote" maxLength={5000} rows={4} defaultValue={v.lessonNote} placeholder="잘한 점, 다음에 바꿀 점" />
      </Field>
    </div>
  );
}

// ── 취소·되돌리기·메모 ─────────────────────────────

export function WithdrawDialog({ target, selected }: { target: TrackingRef; selected: boolean }) {
  return (
    <FormDialog
      trigger="취소·포기로 표시"
      triggerClass={quietButton}
      title={selected ? "협약을 포기했나요?" : "지원을 취소했나요?"}
      description="지금까지의 기록은 그대로 남고, 나중에 되돌릴 수 있어요. 기관에 취소를 알리는 일은 직접 해 주세요."
      action={changeTracking.bind(null, target, "withdrawn")}
      submitLabel="취소·포기로 저장"
      tone="ink"
    >
      {(e) => (
        <Field label="이유" name="reason" error={e.reason}>
          <TextArea name="reason" required maxLength={500} rows={3} invalid={!!e.reason} />
        </Field>
      )}
    </FormDialog>
  );
}

export function RevertDialog({ target, to }: { target: TrackingRef; to: "submitted" | "review" }) {
  const review = to === "review";
  return (
    <FormDialog
      trigger={review ? "리뷰 중으로 되돌리기" : "결과 대기로 되돌리기"}
      triggerClass={quietButton}
      title={review ? "리뷰 중으로 되돌릴까요?" : "결과 대기로 되돌릴까요?"}
      description={review ? "지원 현황에서 빠지고 초안·리뷰 보드로 돌아가요. 입력한 단계는 남아 있다가 다시 제출하면 보여요." : "제출일과 단계, 피드백, 회고는 그대로 남아요. 결과를 받은 날만 지워요."}
      action={changeTracking.bind(null, target, to)}
      submitLabel="되돌리기"
      tone="ink"
    >
      {() => null}
    </FormDialog>
  );
}

export function MemoForm({ applicationId }: { applicationId: string }) {
  const [text, setText] = useState("");
  const [state, run, pending] = useActionState<TrackingState | null, FormData>(async (_prev, fd) => {
    const r = await saveMemo(applicationId, fd);
    if (r.ok) setText("");
    return r;
  }, null);
  return (
    <form action={run} onSubmit={submitWith(run)} className="flex flex-col gap-3">
      <textarea
        name="memo"
        aria-label="메모"
        rows={3}
        maxLength={2000}
        value={text}
        onChange={(ev) => setText(ev.target.value)}
        placeholder="기관과 통화한 내용, 준비 상황을 남겨 두세요"
        className="w-full rounded-md border border-line-strong bg-surface px-4 py-3 text-[14px] leading-[1.7] outline-none focus:border-accent"
      />
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending || !text.trim()} className={buttonClass("soft", "sm")}>
          {pending ? "저장하는 중" : "메모 남기기"}
        </button>
        <ErrorText message={state && !state.ok ? state.message : null} />
      </div>
    </form>
  );
}
