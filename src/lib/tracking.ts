// 지원 현황: 단계 표기와 다음 일정 계산 (화면·서버 공통, 순수). 날짜는 KST 달력 날짜로 비교한다
import { URGENT_DAYS } from "./dday";
import { kstDateString, kstYmd } from "./kst";
import type { ApplicationStatus } from "./status";

export const STEP_KINDS = ["document", "presentation", "site", "agreement", "other"] as const;
export type StepKind = (typeof STEP_KINDS)[number];
export const STEP_KIND_LABEL: Record<StepKind, string> = { document: "서류평가", presentation: "발표평가", site: "현장평가", agreement: "협약", other: "기타" };

export const STEP_STATES = ["pending", "passed", "failed", "done", "canceled"] as const;
export type StepState = (typeof STEP_STATES)[number];
export const STEP_STATE_LABEL: Record<StepState, string> = { pending: "진행 전", passed: "통과", failed: "탈락", done: "완료", canceled: "취소됨" };

/** 통과·탈락이 있는 평가 단계. 협약·기타는 완료만 있다 */
export const isEvaluation = (kind: StepKind) => kind === "document" || kind === "presentation" || kind === "site";
/** 우리가 가거나 처리하는 날짜가 있는 단계 (서류평가는 결과 발표일만) */
export const hasEvent = (kind: StepKind) => kind !== "document";
export const allowedStepStates = (kind: StepKind): StepState[] => (isEvaluation(kind) ? ["pending", "passed", "failed", "canceled"] : ["pending", "done", "canceled"]);

export type TrackStep = {
  id: string;
  kind: StepKind;
  label: string;
  eventDate: Date | null;
  eventTime: string | null;
  eventText: string | null;
  place: string | null;
  resultDate: Date | null;
  resultText: string | null;
  state: StepState;
  attendeeIds: string[];
};
export type TrackApp = { status: ApplicationStatus; finalResultDate: Date | null; finalResultText: string | null; steps: TrackStep[] };

/**
 * - result: 결과 발표일이 지났거나 탈락한 단계가 있는데 결과를 적지 않음
 * - confirm: 일정이 지났는데 끝났는지, 결과가 언제 나오는지 적지 않음
 * - date: 오늘이거나 남은 일정 / text: 날짜 없이 문구만 / unknown: 아무것도 모름
 */
export type ScheduleType = "result" | "confirm" | "date" | "text" | "unknown";
export type ScheduleItem = {
  key: string;
  type: ScheduleType;
  label: string;
  date: Date | null;
  time: string | null;
  text: string | null;
  place: string | null;
  attendeeIds: string[];
  /** 오늘 0, 지났으면 음수 */
  daysLeft: number | null;
  urgent: boolean;
};

const RANK: Record<ScheduleType, number> = { result: 0, confirm: 1, date: 2, text: 3, unknown: 4 };
/** 우리가 가거나 처리하는 일정인지 (아니면 결과 발표) */
export const isOurEvent = (i: Pick<ScheduleItem, "key">) => i.key.endsWith(":event");
export const needsAttention = (i: ScheduleItem) => i.type === "result" || i.type === "confirm";

const dayNumber = (d: Date) => {
  const { year, month, day } = kstYmd(d);
  return Math.round(Date.UTC(year, month - 1, day) / 86_400_000);
};
/** 오늘부터 며칠 남았는지 (KST) */
export const daysUntil = (d: Date, now: Date) => dayNumber(d) - dayNumber(now);

const eventLabel = (s: Pick<TrackStep, "kind" | "label">) => (s.kind === "agreement" ? `${s.label} 마감` : s.label);
const FINAL = "최종 결과 발표";
/** 날짜가 없으면 맨 뒤로 */
const NO_DATE = Number.MAX_SAFE_INTEGER;

/** 남은 일정 전부, 급한 것부터. 첫 번째가 그 지원의 "다음 일정" */
export function scheduleItems(app: TrackApp, now: Date): ScheduleItem[] {
  const items: ScheduleItem[] = [];
  const push = (key: string, type: ScheduleType, label: string, v: { date?: Date | null; text?: string | null; step?: TrackStep } = {}) => {
    const date = v.date ?? null;
    const daysLeft = date ? daysUntil(date, now) : null;
    items.push({
      key,
      type,
      label,
      date,
      time: v.step?.eventTime ?? null,
      text: v.text ?? null,
      place: v.step?.place ?? null,
      attendeeIds: v.step?.attendeeIds ?? [],
      daysLeft,
      urgent: type === "date" && daysLeft !== null && daysLeft <= URGENT_DAYS,
    });
  };
  const past = (d: Date | null) => !!d && daysUntil(d, now) < 0;
  /** 결과 발표일: 지났으면 결과 확인, 아니면 일정. 날짜가 없으면 문구 */
  const pushResult = (key: string, label: string, date: Date | null, text: string | null) => {
    if (date) push(key, past(date) ? "result" : "date", label, { date });
    else if (text) push(key, "text", label, { text });
    return !!(date || text);
  };

  const waiting = app.status === "submitted";
  const selected = app.status === "result_pass";
  if (!waiting && !selected) return [];

  for (const s of app.steps) {
    if (s.state !== "pending") continue;
    const evaluation = isEvaluation(s.kind);
    // 결과를 기다리는 동안은 협약 빼고 전부, 선정된 뒤에는 협약·기타만
    if (waiting ? s.kind === "agreement" : evaluation) continue;

    if (!evaluation) {
      if (s.eventDate) push(`${s.id}:event`, past(s.eventDate) ? "confirm" : "date", eventLabel(s), { date: s.eventDate, step: s });
      else push(`${s.id}:event`, s.eventText ? "text" : "unknown", eventLabel(s), { text: s.eventText, step: s });
      continue;
    }

    const resultLabel = `${s.label} 결과 발표`;
    if (past(s.resultDate)) {
      push(`${s.id}:result`, "result", resultLabel, { date: s.resultDate });
      continue;
    }
    if (s.eventDate && past(s.eventDate)) {
      if (!pushResult(`${s.id}:result`, resultLabel, s.resultDate, s.resultText)) push(`${s.id}:result`, "confirm", resultLabel);
      continue;
    }
    const hasEventInfo = !!(s.eventDate || s.eventText);
    if (s.eventDate) push(`${s.id}:event`, "date", s.label, { date: s.eventDate, step: s });
    else if (s.eventText) push(`${s.id}:event`, "text", s.label, { text: s.eventText, step: s });
    const hasResultInfo = pushResult(`${s.id}:result`, resultLabel, s.resultDate, s.resultText);
    if (!hasEventInfo && !hasResultInfo) push(`${s.id}:event`, "unknown", s.label);
  }

  if (waiting) {
    if (app.steps.some((s) => isEvaluation(s.kind) && s.state === "failed")) push("failed", "result", "최종 결과");
    if (!pushResult("final", FINAL, app.finalResultDate, app.finalResultText)) push("final", "unknown", FINAL);
  }

  return items.sort(
    (a, b) =>
      RANK[a.type] - RANK[b.type] ||
      (a.date?.getTime() ?? NO_DATE) - (b.date?.getTime() ?? NO_DATE) ||
      (a.time ?? "").localeCompare(b.time ?? ""),
  );
}

export const SOON_DAYS = 30;
/** 목록 위 "챙길 일정": 정리하지 않은 것 전부 + 앞으로 30일 */
export const isDueSoon = (i: ScheduleItem) => needsAttention(i) || (i.type === "date" && i.daysLeft !== null && i.daysLeft <= SOON_DAYS);

/** 날짜를 아직 모르는 일정 (문구만 있거나 아무것도 모름). D-day·알림에는 쓰지 않고 목록에서 따로 모아 보여 준다 */
export const isUndated = (i: ScheduleItem) => i.type === "text" || i.type === "unknown";

/** 선정 뒤 협약 단계가 있고 모두 끝났는지 (이후 보고·정산은 다루지 않는다) */
export const afterAgreement = (app: Pick<TrackApp, "status" | "steps">) => {
  if (app.status !== "result_pass") return false;
  const agreements = app.steps.filter((s) => s.kind === "agreement");
  return agreements.length > 0 && agreements.every((s) => s.state !== "pending") && !app.steps.some((s) => s.kind === "other" && s.state === "pending");
};

// ── 연도별 성과 ─────────────────────────────

/** 제출한 해 (KST). 제출일이 없으면 null */
export const trackingYear = (submittedAt: Date | null) => (submittedAt ? kstYmd(submittedAt).year : null);

export type YearSummary = { year: number; submitted: number; waiting: number; pass: number; fail: number; withdrawn: number };

/** 제출한 해마다 건수, 최근 해부터. 제출일이 없는 기록은 넣지 않는다. 비율은 계산하지 않는다(건수가 적은 동안) */
export function yearSummaries(apps: { status: ApplicationStatus; submittedAt: Date | null }[]): YearSummary[] {
  const byYear = new Map<number, YearSummary>();
  for (const a of apps) {
    const year = trackingYear(a.submittedAt);
    if (year === null) continue;
    const s = byYear.get(year) ?? { year, submitted: 0, waiting: 0, pass: 0, fail: 0, withdrawn: 0 };
    s.submitted++;
    if (a.status === "submitted") s.waiting++;
    else if (a.status === "result_pass") s.pass++;
    else if (a.status === "result_fail") s.fail++;
    else if (a.status === "withdrawn") s.withdrawn++;
    byYear.set(year, s);
  }
  return [...byYear.values()].sort((a, b) => b.year - a.year);
}

/** 한 줄 설명: "서류평가 결과 발표일이 3일 지났어요" / "발표평가" */
export function scheduleText(i: ScheduleItem): string {
  switch (i.type) {
    case "result":
      return i.daysLeft === null ? "탈락으로 적은 단계가 있어요. 최종 결과를 적어 주세요" : `${i.label}일이 ${-i.daysLeft}일 지났어요. 결과를 적어 주세요`;
    case "confirm":
      return i.daysLeft === null ? `${i.label}일을 확인해 주세요` : `${withDue(i.label)} 지났어요. 완료했는지 확인해 주세요`;
    case "date":
      return i.label;
    case "text":
      return `${i.label} ${i.text} · 정확한 날짜 확인 필요`;
    case "unknown":
      return `${i.label} 일정 확인 필요`;
  }
}
const withDue = (label: string) => (label.endsWith("마감") ? `${label}이` : `${label} 날짜가`);

export const trackDday = (daysLeft: number) => (daysLeft === 0 ? "오늘" : daysLeft > 0 ? `D-${daysLeft}` : `${-daysLeft}일 지남`);

// ── 단계 줄 ─────────────────────────────

export type TrackNode = { key: string; label: string; state: "done" | "failed" | "canceled" | "current" | "todo" };
export const TRACK_NODE_LABEL: Record<TrackNode["state"], string> = { done: "끝남", failed: "탈락", canceled: "취소됨", current: "지금 단계", todo: "남음" };

/** 협약 앞까지의 단계 → 최종 결과 → 협약. 지금 단계는 하나만 */
export function trackNodes(app: Pick<TrackApp, "status" | "steps">): TrackNode[] {
  const waiting = app.status === "submitted";
  const selected = app.status === "result_pass";
  let current = false;
  const node = (key: string, label: string, state: StepState, active: boolean): TrackNode => {
    if (state === "passed" || state === "done") return { key, label, state: "done" };
    if (state === "failed" || state === "canceled") return { key, label, state };
    if (active && !current) {
      current = true;
      return { key, label, state: "current" };
    }
    return { key, label, state: "todo" };
  };
  const before = app.steps.filter((s) => s.kind !== "agreement").map((s) => node(s.id, s.label, s.state, waiting || (selected && !isEvaluation(s.kind))));
  const final = node("final", "최종 결과", selected ? "passed" : app.status === "result_fail" ? "failed" : app.status === "withdrawn" ? "canceled" : "pending", waiting);
  const after = app.steps.filter((s) => s.kind === "agreement").map((s) => node(s.id, s.label, s.state, selected));
  return [...before, final, ...after];
}

// ── 변경 기록 문구 ─────────────────────────────

const dateText = (date: Date | null, text: string | null, time: string | null = null) =>
  date ? [kstDateString(date), time].filter(Boolean).join(" ") : (text ?? "미정");

type StepDates = Pick<TrackStep, "label" | "eventDate" | "eventTime" | "eventText" | "resultDate" | "resultText">;

/** 단계를 고쳤을 때 기록에 남길 한 줄. 날짜가 그대로면 "정보를 고쳤어요" */
export function stepChangeText(before: StepDates, after: StepDates): string {
  const parts: string[] = [];
  const [e1, e2] = [dateText(before.eventDate, before.eventText, before.eventTime), dateText(after.eventDate, after.eventText, after.eventTime)];
  const [r1, r2] = [dateText(before.resultDate, before.resultText), dateText(after.resultDate, after.resultText)];
  if (e1 !== e2) parts.push(`일정 ${e1} → ${e2}`);
  if (r1 !== r2) parts.push(`결과 발표일 ${r1} → ${r2}`);
  return `${after.label}: ${parts.length ? parts.join(", ") : "정보를 고쳤어요"}`;
}

export function finalDateChangeText(before: Pick<TrackApp, "finalResultDate" | "finalResultText">, after: Pick<TrackApp, "finalResultDate" | "finalResultText">): string {
  return `최종 결과 발표일 ${dateText(before.finalResultDate, before.finalResultText)} → ${dateText(after.finalResultDate, after.finalResultText)}`;
}
