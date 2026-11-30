// 기관 안내문 → 일정 후보. 저장하지 않는다 (안내문도, 후보도). 사람이 확인하고 단계 창에서 저장한다
// server-only를 붙이지 않는다: tsx 스크립트로 실제 안내문을 확인할 때도 쓴다
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { quoted, readDate, readTime } from "@/lib/noticeDates";
import type { NoticeCandidate } from "@/lib/noticeSchedule";
import type { ApplicationStatus } from "@/lib/status";
import { hasEvent, isEvaluation, STEP_KIND_LABEL, type StepKind, type StepState } from "@/lib/tracking";
import { llmError, urlsIn } from "@/server/events/extract";
import { getLlm, llmConfigured, MODELS } from "@/server/llm";
import { SCHEDULE_EXTRACT_SYSTEM, ScheduleExtractSchema, scheduleExtractUserMessage, type ScheduleExtract } from "@/server/prompts/schedule-extract.v1";
import { normalizeUrl } from "@/server/sources/fetchPage";

export type NoticeApp = {
  status: ApplicationStatus;
  announcement: { title: string; organization: string | null };
  steps: { id: string; kind: StepKind; label: string; state: StepState }[];
};
export type NoticeResult = { ok: true; candidates: NoticeCandidate[] } | { ok: false; message: string };

const MAX_CANDIDATES = 10;

/** LLM 결과를 안내문과 다시 맞춘다. 안내문에 없는 값은 버리고, 날짜는 코드가 정한다 */
export function toCandidates(llm: ScheduleExtract, notice: string, app: Pick<NoticeApp, "status" | "steps">, now: Date): NoticeCandidate[] {
  const copy = (v: string | null, max: number) => quoted(v, notice)?.slice(0, max) ?? "";
  const urls = new Set(urlsIn(notice));
  const used = new Set<string>();
  const out: NoticeCandidate[] = [];

  for (const item of llm.items) {
    const { kind } = item;
    // 선정된 뒤에는 협약·기타만, 결과를 기다리는 동안에만 최종 결과 발표일
    if (app.status === "submitted" ? false : kind === "final" || isEvaluation(kind)) continue;
    const final = kind === "final";
    const event = !final && hasEvent(kind);
    const none = { date: null, text: null, check: null };
    const when = event ? readDate(item.eventDate, notice, now) : none;
    const result = final || isEvaluation(kind) ? readDate(item.resultDate, notice, now) : none;
    // 시간은 날짜가 있어야 저장할 수 있다. 날짜를 못 정했으면 원문에 붙여 남긴다
    const time = event ? readTime(item.eventTime, notice) : { time: null, check: null };
    const timeText = event && !when.date && when.text ? copy(item.eventTime, 60) : "";
    const label = copy(item.label, 100);
    const url = item.url?.trim() ?? "";

    const c: NoticeCandidate = {
      key: String(out.length),
      kind,
      label: final ? "" : label || (kind === "other" ? "" : STEP_KIND_LABEL[kind]),
      stepId: null,
      eventDate: when.date ?? "",
      eventTime: (when.date && time.time) || "",
      eventText: [when.text, when.text && !when.text.includes(timeText) ? timeText : ""].filter(Boolean).join(" ").slice(0, 200),
      place: event ? copy(item.place, 300) : "",
      url: !final && urls.has(url) ? safeUrl(url) : "",
      resultDate: result.date ?? "",
      resultText: result.text ?? "",
      memo: final ? "" : item.prepare.flatMap((p) => quoted(p, notice) ?? []).join("\n").slice(0, 2000),
      quote: copy(item.quote, 300) || null,
      checks: [...new Set([when.check, when.date ? time.check : null, result.check && `결과 발표일: ${result.check}`].filter((v) => v !== null))],
    };
    const empty = ![c.eventDate, c.eventText, c.place, c.url, c.resultDate, c.resultText, c.memo].some(Boolean);
    if (empty && !c.checks.length) continue;

    if (kind !== "final") {
      const same = app.steps.filter((s) => s.kind === kind && s.state === "pending" && !used.has(s.id));
      const named = same.filter((s) => s.label === c.label);
      // 기타는 이름이 같을 때만 같은 일정으로 본다
      const match = named.length === 1 ? named[0] : kind !== "other" && same.length === 1 ? same[0] : null;
      if (match) used.add(match.id);
      c.stepId = match?.id ?? null;
    }
    out.push(c);
    if (out.length === MAX_CANDIDATES) break;
  }
  return out;
}

function safeUrl(url: string) {
  try {
    return normalizeUrl(url);
  } catch {
    return "";
  }
}

export async function extractSchedule(app: NoticeApp, notice: string, now = new Date()): Promise<NoticeResult> {
  if (!llmConfigured()) return { ok: false, message: "Anthropic 연결 키가 없어요. 회사 프로필의 연결 키에 넣거나 단계를 직접 추가해 주세요" };
  try {
    const response = await getLlm().messages.parse({
      model: MODELS.extract(),
      max_tokens: 16000,
      output_config: { effort: "low", format: zodOutputFormat(ScheduleExtractSchema) },
      system: SCHEDULE_EXTRACT_SYSTEM,
      messages: [{ role: "user", content: scheduleExtractUserMessage(app.announcement, notice) }],
    });
    if (response.stop_reason === "refusal" || !response.parsed_output) return { ok: false, message: "일정을 찾지 못했어요. 단계를 직접 추가해 주세요" };
    return { ok: true, candidates: toCandidates(response.parsed_output, notice, app, now) };
  } catch (e) {
    return { ok: false, message: `${llmError(e)}. 다시 하거나 단계를 직접 추가해 주세요` };
  }
}
