// 안내문에서 찾은 일정 후보 (화면·서버 공통, 순수). 저장은 사람이 단계 창에서 확인한 뒤에만 한다
import { STEP_KIND_LABEL, type StepKind } from "./tracking";

export const MAX_NOTICE = 20_000;

/** 단계 입력 창의 칸과 같은 값 ("" = 비어 있음) */
export type StepForm = {
  kind: StepKind;
  label: string;
  eventDate: string;
  eventTime: string;
  eventText: string;
  place: string;
  url: string;
  resultDate: string;
  resultText: string;
  memo: string;
};

export type NoticeCandidate = Omit<StepForm, "kind"> & {
  key: string;
  kind: StepKind | "final";
  /** 고칠 만한 기존 단계. 하나로 정해질 때만 */
  stepId: string | null;
  quote: string | null;
  checks: string[];
};

export const candidateLabel = (c: Pick<NoticeCandidate, "kind" | "label">) => (c.kind === "final" ? "최종 결과 발표" : c.label || STEP_KIND_LABEL[c.kind]);

/** 날짜를 알면 예전 문구를 지우고, 문구만 알면 이미 있는 날짜는 그대로 둔다 */
export function mergeDate(before: { date: string; text: string }, found: { date: string; text: string }) {
  if (found.date) return { date: found.date, text: "" };
  return found.text && !before.date ? { date: "", text: found.text } : before;
}

/** 기존 단계에 후보를 덮어쓴 값. 후보에 없는 칸은 그대로 둔다 */
export function mergeStep<T extends StepForm>(before: T, c: NoticeCandidate): T {
  const event = mergeDate({ date: before.eventDate, text: before.eventText }, { date: c.eventDate, text: c.eventText });
  const result = mergeDate({ date: before.resultDate, text: before.resultText }, { date: c.resultDate, text: c.resultText });
  const moved = !!c.eventDate && c.eventDate !== before.eventDate;
  const memo = c.memo && !before.memo.includes(c.memo) ? [before.memo, c.memo].filter(Boolean).join("\n") : before.memo;
  return {
    ...before,
    eventDate: event.date,
    eventText: event.text,
    // 날짜가 바뀌었는데 새 시간을 모르면 예전 시간을 남기지 않는다
    eventTime: !c.eventDate ? before.eventTime : c.eventTime || (moved ? "" : before.eventTime),
    resultDate: result.date,
    resultText: result.text,
    place: c.place || before.place,
    url: c.url || before.url,
    memo: memo.slice(0, 2000),
  };
}
