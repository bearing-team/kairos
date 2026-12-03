// 행사 추천 (M6 2단계 ③): 규칙 메모 + LLM(event-score.v1). 검토 전·아직 안 끝난 행사만, 하루 상한, 내용이 바뀌면 다시.
// 워커·tsx에서도 쓰므로 server-only를 붙이지 않는다
import { createHash } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { prisma } from "@/server/db";
import { getCompany } from "@/server/company";
import { getLlm, llmConfigured, MODELS } from "@/server/llm";
import { companyBlock } from "@/server/prompts/company-block";
import {
  EVENT_SCORE_PROMPT_VERSION, EventScoreSchema, eventScoreSystem, eventScoreUserMessage, type EventScoreInput, type EventScoreOutput,
} from "@/server/prompts/event-score.v1";
import { eventRuleNotes } from "@/lib/eventFit";
import { kstDayStart } from "@/lib/kst";

/** 하루에 추천을 만드는 최대 개수 (비용). 0이면 만들지 않는다 */
export const EVENT_SCORE_MAX_PER_DAY = () => Math.max(0, Number(process.env.EVENT_SCORE_MAX_PER_DAY ?? 20) || 0);
const CONCURRENCY = 2;
const STALE_CLAIM_MS = 10 * 60_000;

/** 추천할 때 보는 내용의 해시. 이게 바뀌면(고치기·다시 가져오기·프롬프트 버전) 다시 추천한다 */
export function eventFitHash(e: EventScoreInput): string {
  const body = JSON.stringify([
    EVENT_SCORE_PROMPT_VERSION, e.title, e.organizer, e.startDate?.toISOString() ?? null, e.endDate?.toISOString() ?? null, e.dateText, e.venue, e.region, e.target, e.summary,
    e.options.map((o) => [o.kind, o.label, o.applyEnd?.toISOString() ?? null, o.applyText, o.note]),
  ]);
  return createHash("sha256").update(body).digest("hex");
}

const clean = (xs: string[], max: number, len: number) => xs.map((s) => s.trim().slice(0, len)).filter(Boolean).slice(0, max);

/** 받은 출력 정리: 개수·길이 자르고, 목록에 없는 참가 방식은 버린다 */
export function cleanEventScore(out: EventScoreOutput, optionLabels: string[]): EventScoreOutput {
  const option = out.option?.trim() ?? null;
  return { fit: out.fit, option: option && optionLabels.includes(option) ? option : null, reasons: clean(out.reasons, 2, 60), checks: clean(out.checks, 3, 80) };
}

type ScoreResult = { ok: true; output: EventScoreOutput; model: string } | { ok: false; error: string };

/** LLM 1회. 스키마 검증 실패면 1번만 다시 (공고 점수와 같다) */
async function scoreEvent(system: string, e: EventScoreInput, notes: string[], now: Date): Promise<ScoreResult> {
  const model = MODELS.score();
  const user = eventScoreUserMessage(e, notes, now);
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await getLlm().messages.parse({
        model,
        max_tokens: 4000,
        output_config: { effort: "low", format: zodOutputFormat(EventScoreSchema) },
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: user }],
      });
      if (response.stop_reason === "refusal") return { ok: false, error: "모델이 응답을 거절했어요" };
      const out = response.parsed_output;
      if (response.stop_reason === "max_tokens" || !out) {
        if (attempt === 2) return { ok: false, error: response.stop_reason === "max_tokens" ? "응답이 잘렸어요" : "응답 형식이 맞지 않아요" };
        continue;
      }
      return { ok: true, output: cleanEventScore(out, e.options.map((o) => o.label.trim())), model };
    } catch (err) {
      if (err instanceof Anthropic.APIError) {
        return {
          ok: false,
          error: err instanceof Anthropic.RateLimitError ? "요청 한도에 걸렸어요" : err instanceof Anthropic.AuthenticationError ? "ANTHROPIC_API_KEY가 올바르지 않아요" : `API 오류 (${err.status ?? "연결"})`,
        };
      }
      if (attempt === 2) return { ok: false, error: `응답 검증 실패: ${err instanceof Error ? err.message.slice(0, 200) : String(err)}` };
    }
  }
  return { ok: false, error: "추천을 만들지 못했어요" };
}

const eventSelect = {
  id: true, title: true, organizer: true, startDate: true, endDate: true, dateText: true, venue: true, region: true, target: true, summary: true,
  fitHash: true, fitError: true, fitAt: true,
  options: { orderBy: { order: "asc" as const }, select: { kind: true, label: true, applyEnd: true, applyText: true, note: true } },
};

export type EventScoreRun = { scored: number; failed: number; remaining: number; skipped?: "no-key" | "daily-limit" };

/**
 * 추천이 필요한 행사: 검토 전, 아직 안 끝남, 추천 중이 아님, 본 내용(해시)이 지금과 다름.
 * 실패한 행사는 다음 날 다시 (일시적인 API 오류를 매시간 되풀이하지 않게). 사람이 "다시 추천받기"를 누르면 retryFailed
 */
export async function scorePendingEvents(opts: { now?: Date; retryFailed?: boolean } = {}): Promise<EventScoreRun> {
  const now = opts.now ?? new Date();
  const company = await getCompany();
  const today = kstDayStart(now);
  await prisma.event.updateMany({ where: { companyId: company.id, fitClaimedAt: { lt: new Date(now.getTime() - STALE_CLAIM_MS) } }, data: { fitClaimedAt: null } });

  const rows = await prisma.event.findMany({
    where: { companyId: company.id, status: "pending", fitClaimedAt: null, OR: [{ startDate: null }, { endDate: { gte: today } }, { endDate: null, startDate: { gte: today } }] },
    orderBy: [{ startDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    take: 200,
    select: eventSelect,
  });
  const due = rows.flatMap((r) => {
    const hash = eventFitHash(r);
    const failedToday = !opts.retryFailed && !!r.fitError && !!r.fitAt && r.fitAt >= today;
    return r.fitHash !== hash && !failedToday ? [{ ...r, hash }] : [];
  });
  if (!due.length) return { scored: 0, failed: 0, remaining: 0 };
  if (!llmConfigured()) return { scored: 0, failed: 0, remaining: due.length, skipped: "no-key" };

  const used = await prisma.event.count({ where: { companyId: company.id, fitAt: { gte: today } } });
  const quota = Math.max(0, EVENT_SCORE_MAX_PER_DAY() - used);
  if (!quota) return { scored: 0, failed: 0, remaining: due.length, skipped: "daily-limit" };

  const [cards, facts] = await Promise.all([
    prisma.itemCard.findMany({ where: { companyId: company.id }, orderBy: { createdAt: "asc" } }),
    prisma.companyFact.findMany({ where: { companyId: company.id }, orderBy: { createdAt: "asc" }, select: { kind: true, label: true, value: true, asOf: true, note: true } }),
  ]);
  const system = eventScoreSystem(companyBlock(company, cards, null, now, facts));

  let scored = 0;
  let failed = 0;
  const queue = due.slice(0, quota);
  const work = async () => {
    for (let e = queue.shift(); e; e = queue.shift()) {
      const claimed = await prisma.event.updateMany({ where: { id: e.id, companyId: company.id, status: "pending", fitClaimedAt: null }, data: { fitClaimedAt: new Date() } });
      if (!claimed.count) continue;
      const r = await scoreEvent(system, e, eventRuleNotes(company, e), now);
      const at = new Date();
      if (r.ok) scored++;
      else failed++;
      await prisma.event.update({
        where: { id: e.id },
        data: r.ok
          ? { fitLevel: r.output.fit, fitOption: r.output.option, fitReasons: r.output.reasons, fitChecks: r.output.checks, fitHash: e.hash, fitError: null, fitModel: r.model, fitPromptVersion: EVENT_SCORE_PROMPT_VERSION, fitAt: at, fitClaimedAt: null }
          : { fitError: r.error, fitAt: at, fitClaimedAt: null },
      });
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, work));
  return { scored, failed, remaining: due.length - scored - failed };
}

export function describeEventScore(r: EventScoreRun) {
  if (r.skipped === "no-key") return `추천 건너뜀 — ANTHROPIC_API_KEY가 없어요 (대기 ${r.remaining}건)`;
  if (r.skipped === "daily-limit") return `추천 건너뜀 — 오늘 상한에 닿았어요 (대기 ${r.remaining}건)`;
  return `추천 ${r.scored}건${r.failed ? ` · 실패 ${r.failed}건` : ""} · 남은 대기 ${r.remaining}`;
}
