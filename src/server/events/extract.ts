// 주소·안내문 → 행사 필드. 저장은 사람이 확인한 뒤 (store.ts)
// server-only를 붙이지 않는다: 자동 수집(3단계)을 워커에서도 쓴다
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { kstDateString } from "@/lib/kst";
import { normalizeRegion } from "@/lib/region";
import { getLlm, llmConfigured, MODELS } from "@/server/llm";
import { EVENT_EXTRACT_SYSTEM, EventExtractSchema, eventExtractUserMessage, type EventExtract, type EventExtractInput } from "@/server/prompts/event-extract.v1";
import { parseKstDate } from "@/server/sources/dates";
import { fetchHtml } from "@/server/sources/fetchPage";
import { assertRobotsAllowed } from "@/server/sources/robots";
import { isGoogleForm, readEventPage, type EventPage } from "./eventPage";

export type EventFields = Omit<EventExtract, "isEvent">;
export type EventExtractResult = { url: string | null; sourceText: string | null; fields: EventFields; notes: string[]; isEvent: boolean | null };
// isEvent: 행사 안내로 보이는지. LLM이 돌지 않았거나 실패하면 null

const EMPTY: EventFields = { title: null, organizer: null, startDate: null, endDate: null, dateText: null, venue: null, region: null, target: null, summary: null, options: [], checks: [] };

const day = (v: string | null) => {
  const d = v ? parseKstDate(v) : null;
  return d ? kstDateString(d) : null;
};
const text = (v: string | null | undefined) => v?.trim() || null;

/** 글 안의 주소들 (문장 끝 기호는 뺀다) */
export function urlsIn(s: string): string[] {
  return [...s.matchAll(/https?:\/\/[^\s<>"'）)\]]+/g)].map((m) => m[0].replace(/[.,;:!?]+$/, ""));
}

/** LLM 결과를 입력과 맞춰 다시 검사한다: 날짜 형식, 입력에 없는 주소, 구조화 데이터와 다른 날짜 */
export function reconcile(llm: EventExtract | null, input: EventExtractInput): EventFields {
  const structured = input.page?.structured ?? [];
  // 행사가 여러 개인 목록 페이지면 어느 행사인지 모르니 덮어쓰지 않는다
  const s = structured.length === 1 ? structured[0] : null;
  const f: EventFields = llm
    ? {
        title: text(llm.title), organizer: text(llm.organizer), dateText: text(llm.dateText), venue: text(llm.venue), target: text(llm.target), summary: text(llm.summary),
        region: normalizeRegion(llm.region),
        startDate: day(llm.startDate), endDate: day(llm.endDate),
        options: llm.options,
        checks: llm.checks.map((c) => c.trim()).filter(Boolean).slice(0, 4),
      }
    : { ...EMPTY };

  if (s) {
    f.title ??= s.title;
    f.organizer ??= s.organizer;
    f.venue ??= s.venue;
    f.region ??= s.region;
    f.summary ??= s.summary;
    if (s.startDate) {
      const differs = f.startDate && (f.startDate !== s.startDate || (f.endDate ?? f.startDate) !== (s.endDate ?? s.startDate));
      if (differs) {
        const range = (a: string, b: string | null) => (b && b !== a ? `${a} ~ ${b}` : a);
        f.checks = [`행사일 확인 (페이지 ${range(s.startDate, s.endDate)}, 안내 ${range(f.startDate!, f.endDate)})`, ...f.checks];
      }
      f.startDate = s.startDate;
      f.endDate = s.endDate;
    }
  }
  if (!f.startDate || (f.endDate && f.endDate <= f.startDate)) f.endDate = null;

  const known = new Set([...urlsIn(input.notice ?? ""), ...urlsIn(input.page?.text ?? ""), ...(input.page?.links.map((l) => l.href) ?? []), ...(input.url ? [input.url] : [])]);
  f.options = f.options
    .filter((o) => o.label.trim())
    .slice(0, 10)
    .map((o) => ({
      ...o,
      label: o.label.trim(),
      applyEnd: day(o.applyEnd),
      applyText: text(o.applyText),
      note: text(o.note),
      applyUrl: o.applyUrl && known.has(o.applyUrl.trim()) ? o.applyUrl.trim() : null,
    }));
  return f;
}

export function llmError(e: unknown) {
  if (e instanceof Anthropic.RateLimitError) return "요청이 많아 자동 정리를 못 했어요";
  if (e instanceof Anthropic.AuthenticationError) return "ANTHROPIC_API_KEY가 올바르지 않아요";
  if (e instanceof Anthropic.APIError) return `자동 정리 중 오류가 났어요${e.status ? ` (${e.status})` : ""}`;
  return "자동 정리 중 오류가 났어요";
}

/** url은 cleanEventUrl()을 거친 값. 주소와 안내문 중 하나는 있어야 한다. auto = 목록에서 이어서 여는 경우 (robots.txt를 따른다) */
export async function extractEvent(url: string | null, notice: string | null, { auto = false } = {}): Promise<EventExtractResult> {
  const notes: string[] = [];
  let page: EventPage | null = null;
  if (url && isGoogleForm(url)) {
    if (!notice) throw new Error("구글폼은 내용을 읽을 수 없어요. 받은 안내문을 함께 붙여 넣어 주세요");
    notes.push("구글폼은 열지 않고 주소만 남겼어요.");
  } else if (url) {
    try {
      if (auto) await assertRobotsAllowed(url);
      const res = await fetchHtml(url);
      if (auto && res.url !== url) await assertRobotsAllowed(res.url);
      page = readEventPage(res.html, res.url);
    } catch (e) {
      if (!notice) throw new Error(`${e instanceof Error ? e.message : "페이지를 열지 못했어요"}. 안내문을 붙여 넣어도 추가할 수 있어요`);
      notes.push("페이지를 열지 못해 안내문만 읽었어요.");
    }
    if (page && page.text.length < 200 && !notice) {
      notes.push(
        page.structured.length
          ? "본문을 스크립트로 그리는 페이지라 기본 정보만 읽었어요. 참가 방식과 신청 마감은 직접 확인해 주세요."
          : "페이지 본문을 거의 읽지 못했어요. 안내문을 붙여 넣으면 더 정확해요.",
      );
    }
  }

  const input: EventExtractInput = { url, page, notice };
  let llm: EventExtract | null = null;
  if (!llmConfigured()) {
    notes.push("ANTHROPIC_API_KEY가 없어 자동 정리를 건너뛰었어요. 빈 칸을 직접 채워 주세요.");
  } else {
    try {
      const response = await getLlm().messages.parse({
        model: MODELS.extract(),
        max_tokens: 16000,
        output_config: { effort: "low", format: zodOutputFormat(EventExtractSchema) },
        system: EVENT_EXTRACT_SYSTEM,
        messages: [{ role: "user", content: eventExtractUserMessage(input) }],
      });
      if (response.stop_reason === "refusal" || !response.parsed_output) notes.push("자동 정리에 실패했어요. 빈 칸을 직접 채워 주세요.");
      else llm = response.parsed_output;
    } catch (e) {
      notes.push(`${llmError(e)}. 빈 칸을 직접 채워 주세요.`);
    }
  }
  const isEvent = llm ? llm.isEvent || !!page?.structured.length : null;
  if (page && page.structured.length > 1) notes.push("행사가 여러 개 있는 페이지예요. '행사 모음'에 넣으면 골라서 한꺼번에 가져올 수 있어요.");
  else if (isEvent === false) notes.push("행사 안내가 아닌 것 같아요. 행사 목록이라면 '행사 모음'에 넣어 주세요.");
  return { url, sourceText: notice, fields: reconcile(llm, input), notes, isEvent };
}
