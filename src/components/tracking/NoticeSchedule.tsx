"use client";

import { useActionState, useState } from "react";
import { CalendarSearch, CheckCircle2 } from "lucide-react";
import { findNoticeSchedule, saveFinalResultDate, saveTrackingStep, type NoticeState, type TrackingRef, type TrackingState } from "@/app/(app)/history/actions";
import { Field, TextArea } from "@/components/form/fields";
import { submitWith } from "@/components/form/useFormAction";
import { buttonClass } from "@/components/ui/Button";
import { weekday } from "@/lib/events";
import { candidateLabel, MAX_NOTICE, mergeDate, mergeStep, type NoticeCandidate } from "@/lib/noticeSchedule";
import { hasEvent, isEvaluation } from "@/lib/tracking";
import { FormDialog } from "./FormDialog";
import type { Member } from "./SubmissionFields";
import { EMPTY_STEP, FinalFields, quietButton, StepFields, textButton, type StepValues } from "./TrackingControls";

type When = { date: string; time?: string; text: string };
type Props = { target: TrackingRef; steps: StepValues[]; final: { date: string; text: string }; members: Member[] };

/** 기관에서 받은 글을 붙여 넣으면 일정 후보를 보여 준다. 글과 후보는 저장하지 않고, 후보마다 사람이 확인한 값만 저장한다 */
export function NoticeSchedule(props: Props) {
  const [open, setOpen] = useState(false);
  const [state, action, reading] = useActionState<NoticeState, FormData>(findNoticeSchedule.bind(null, props.target.id), null);
  return (
    <>
      <button type="button" aria-expanded={open} aria-controls="notice-schedule" onClick={() => setOpen(!open)} className={textButton}>
        <CalendarSearch size={14} strokeWidth={2.2} aria-hidden="true" />
        안내문에서 찾기
      </button>
      <div id="notice-schedule" hidden={!open} className="order-last w-full">
        <div className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-6">
          <form action={action} onSubmit={submitWith(action)} className="flex flex-col gap-4">
            <Field label="기관에서 받은 안내문" name="notice" help="메일이나 문자를 그대로 붙여 넣으세요. 내용은 AI(Anthropic)로 보내고 저장하지 않아요. 주민등록번호 같은 개인정보는 빼 주세요">
              <TextArea name="notice" rows={7} required maxLength={MAX_NOTICE} />
            </Field>
            <div className="flex flex-wrap items-center gap-4">
              <button type="submit" disabled={reading} className={buttonClass("soft", "md", "w-full md:w-auto")}>
                {reading ? "찾는 중" : "일정 찾기"}
              </button>
              {state && !state.ok && !reading ? (
                <p role="alert" className="m-0 text-[13px] text-urgent-text">
                  {state.message}
                </p>
              ) : null}
            </div>
          </form>
          {state?.ok && !reading ? <Candidates key={state.key} candidates={state.candidates} {...props} /> : null}
        </div>
      </div>
    </>
  );
}

function Candidates({ candidates, ...props }: Props & { candidates: NoticeCandidate[] }) {
  const [saved, setSaved] = useState<string[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const left = candidates.filter((c) => !removed.includes(c.key));
  if (!candidates.length) {
    return (
      <p role="status" className="m-0 border-t border-line pt-5 text-[14px] leading-[1.7] text-ink-2">
        안내문에서 앞으로의 일정을 찾지 못했어요. 일정이 있다면 단계를 직접 추가해 주세요.
      </p>
    );
  }
  return (
    <div className="flex flex-col border-t border-line pt-5">
      <p role="status" className="m-0 text-[14px] leading-[1.7] text-ink-2">
        {left.length ? "아직 저장하지 않았어요. 안내문과 비교해 보고 하나씩 저장해 주세요." : "남은 후보가 없어요."}
      </p>
      <ul className="m-0 list-none p-0">
        {left.map((c) => (
          <li key={c.key} className="flex flex-col gap-3 border-b border-line py-5 last:border-b-0 last:pb-0">
            {saved.includes(c.key) ? (
              <span className="inline-flex items-center gap-2 text-[14px] font-semibold text-[var(--status-submitted-fg)]">
                <CheckCircle2 size={16} strokeWidth={2} aria-hidden="true" />
                {candidateLabel(c)} 저장했어요
              </span>
            ) : (
              <Candidate c={c} {...props} onSaved={() => setSaved((v) => [...v, c.key])} onRemove={() => setRemoved((v) => [...v, c.key])} />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Candidate({ c, target, steps, final, members, onSaved, onRemove }: Props & { c: NoticeCandidate; onSaved: () => void; onRemove: () => void }) {
  const [stepId, setStepId] = useState(c.stepId ?? "");
  const label = candidateLabel(c);
  const same = steps.filter((s) => s.kind === c.kind);
  // 고른 단계가 그사이 지워졌거나 끝났으면 새 단계로 저장한다
  const step = same.find((s) => s.id === stepId);
  const save = (action: (fd: FormData) => Promise<TrackingState>) => async (fd: FormData) => {
    const r = await action(fd);
    if (r.ok) onSaved();
    return r;
  };
  const dialog = { trigger: "확인하고 저장", triggerLabel: `${label} 확인하고 저장`, triggerClass: buttonClass("soft", "sm"), description: "안내문에서 찾은 값이에요. 틀린 곳을 고친 뒤 저장해 주세요.", submitLabel: "저장하기" };

  const values = c.kind === "final" ? null : step ? mergeStep(step, c) : { ...EMPTY_STEP, ...formValues(c), kind: c.kind };
  const finalAfter = mergeDate(final, { date: c.resultDate, text: c.resultText });

  return (
    <>
      <div className="flex flex-col gap-1 text-[13px] leading-[1.6] text-ink-2">
        <span className="text-[15px] font-bold break-words text-ink">{label}</span>
        {c.kind === "final" ? (
          <WhenLine label="결과 발표" found={{ date: c.resultDate, text: c.resultText }} before={final} />
        ) : (
          <>
            {hasEvent(c.kind) ? (
              <WhenLine
                label={c.kind === "agreement" ? "마감" : "일정"}
                found={{ date: c.eventDate, time: c.eventTime, text: c.eventText }}
                before={step && { date: step.eventDate, time: step.eventTime, text: step.eventText }}
              />
            ) : null}
            {isEvaluation(c.kind) ? <WhenLine label="결과 발표" found={{ date: c.resultDate, text: c.resultText }} before={step && { date: step.resultDate, text: step.resultText }} /> : null}
          </>
        )}
        {c.place ? <span className="break-words">장소 {c.place}</span> : null}
        {c.url ? <span className="break-all">주소 {c.url}</span> : null}
        {c.memo ? <span className="break-words whitespace-pre-line">준비할 것 {c.memo}</span> : null}
        {c.quote ? <span className="break-words text-ink-3">안내문: “{c.quote}”</span> : null}
        {c.checks.map((t) => (
          <span key={t} className="font-semibold text-check-fg">
            확인 필요: {t}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {same.length ? (
          <select
            aria-label={`${label} 저장할 곳`}
            value={step?.id ?? ""}
            onChange={(e) => setStepId(e.target.value)}
            className="h-9 max-w-full rounded-full border border-line-strong bg-surface px-3 text-[13px] outline-none focus:border-accent"
          >
            <option value="">새 단계로 추가</option>
            {same.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label} 고치기
              </option>
            ))}
          </select>
        ) : null}
        {values ? (
          <FormDialog {...dialog} title={step ? `${step.label} 고치기` : "단계 추가"} action={save(saveTrackingStep.bind(null, target, step?.id ?? null))}>
            {(e) => <StepFields v={values} members={members} e={e} />}
          </FormDialog>
        ) : (
          <FormDialog {...dialog} title="최종 결과 발표일" action={save(saveFinalResultDate.bind(null, target))}>
            {(e) => <FinalFields {...finalAfter} e={e} />}
          </FormDialog>
        )}
        <button type="button" onClick={onRemove} aria-label={`${label} 후보 빼기`} className={quietButton}>
          빼기
        </button>
      </div>
    </>
  );
}

function formValues({ label, eventDate, eventTime, eventText, place, url, resultDate, resultText, memo }: NoticeCandidate) {
  return { label, eventDate, eventTime, eventText, place, url, resultDate, resultText, memo };
}

// 해가 바뀌는 일정이 많아 연도까지 보여 준다
const dateText = (ymd: string) => `${ymd.replaceAll("-", ".")}(${weekday(new Date(`${ymd}T00:00:00+09:00`))})`;
const whenText = (w: When) => (w.date ? [dateText(w.date), w.time].filter(Boolean).join(" ") : w.text);

function WhenLine({ label, found, before }: { label: string; found: When; before?: When }) {
  const now = before ? whenText(before) : "";
  const next = whenText(found);
  if (!next) return <span className="text-ink-3">{`${label} 안내문에 없음${now ? ` · 지금 ${now} 그대로` : ""}`}</span>;
  // 문구만 찾았으면 이미 있는 날짜를 지우지 않는다 (mergeDate)
  if (!found.date && before?.date) return <span>{`${label}: ${next} · 정확한 날짜가 아니라서 지금 ${now} 그대로`}</span>;
  return (
    <span className="text-ink">
      {found.date ? `${label} ${next}` : `${label}: ${next}`}
      {now && now !== next ? <span className="text-ink-3"> (지금 {now})</span> : null}
    </span>
  );
}
