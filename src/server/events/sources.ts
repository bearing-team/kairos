// 등록한 행사 모음 확인 (매일 08:20, "지금 확인"). server-only를 붙이지 않는다: 워커·pnpm sync에서도 쓴다
import { kstDateString, kstDayStart } from "@/lib/kst";
import { prisma } from "@/server/db";
import { llmConfigured } from "@/server/llm";
import { secret } from "@/server/secrets";
import { SourceError } from "@/server/sources/types";
import { fetchBizinfoEvents, planBizinfoEvents } from "./bizinfoEvents";
import { loadEventList, pickEvents, planCheck } from "./eventList";
import { importEvent } from "./importEvent";
import { createEvent } from "./store";

/** 확인 중 표시가 이보다 오래되면 멈춘 것으로 보고 다시 돌린다 */
const STALE_MS = 15 * 60_000;
/** 한 번 확인할 때 열어 볼 새 행사 수 (행사마다 LLM 1회). 나머지는 다음 확인 때 */
export const EVENTS_PER_CHECK = 10;
const MAX_TRIES = 3;
const KNOWN_MAX = 3000;

export type EventSourceCheck = { name: string; ok: boolean; skipped?: boolean; created: number; note: string };

export const describeEventCheck = (r: EventSourceCheck) => `${r.ok ? "✓" : r.skipped ? "-" : "✗"} 행사 ${r.name}: ${r.note}`;

export const isCheckingSource = (s: { checkingAt: Date | null }, now = new Date()) => !!s.checkingAt && now.getTime() - s.checkingAt.getTime() < STALE_MS;

/** 확인 중 표시를 잡는다 (동시에 두 번 돌지 않게). 화면은 응답 전에 잡아 두고 뒤에서 claimed로 돌린다 */
export async function claimEventSource(id: string, now = new Date()): Promise<boolean> {
  const r = await prisma.eventSource.updateMany({
    where: { id, OR: [{ checkingAt: null }, { checkingAt: { lt: new Date(now.getTime() - STALE_MS) } }] },
    data: { checkingAt: now },
  });
  return r.count > 0;
}

/** 실패 기록에 이번 결과를 더한다. MAX_TRIES번 실패한 행사는 그만 연다(dropped) */
export function nextFailures(prev: string[], failedNow: string[], settled: string[]): { failed: string[]; dropped: string[] } {
  const done = new Set(settled);
  const all = [...prev, ...failedNow].filter((k) => !done.has(k));
  const tries = (k: string) => all.filter((x) => x === k).length;
  const dropped = [...new Set(all)].filter((k) => tries(k) >= MAX_TRIES);
  return { failed: all.filter((k) => !dropped.includes(k)).slice(-KNOWN_MAX), dropped };
}

/**
 * 행사 모음 하나 확인: 목록 열기 → 처음 보는 줄만 LLM으로 고르기 → 상세를 읽어 "검토 전"으로 저장.
 * 판단이 끝난 줄만 knownLinks에 넣는다. LLM이 실패하면 거기서 멈추고(그때까지 저장한 것은 남긴다) 나머지는 다음에 다시 본다.
 */
export async function checkEventSource(id: string, opts: { now?: Date; claimed?: boolean } = {}): Promise<EventSourceCheck> {
  const now = opts.now ?? new Date();
  const s = await prisma.eventSource.findUnique({ where: { id } });
  if (!s) return { name: id, ok: false, skipped: true, created: 0, note: "연결을 끊은 소스예요" };
  if (!opts.claimed && !(await claimEventSource(id, now))) return { name: s.name, ok: false, skipped: true, created: 0, note: "이미 확인하는 중이에요" };

  // 확인하는 동안 연결을 끊을 수 있다 → update 대신 updateMany
  const finish = (data: { knownLinks?: string[]; failedLinks?: string[]; lastError: string | null; lastNote?: string }) =>
    prisma.eventSource.updateMany({ where: { id }, data: { ...data, checkingAt: null, lastCheckedAt: new Date() } });

  let created = 0;
  try {
    if (s.kind === "bizinfo_api") {
      const r = await checkBizinfo(s, now);
      created = r.created;
      await finish({ knownLinks: r.knownLinks, lastError: null, lastNote: r.note });
      return { name: s.name, ok: true, created, note: r.note };
    }
    if (!llmConfigured()) throw new Error("ANTHROPIC_API_KEY가 없어 행사를 고를 수 없어요");
    const page = await loadEventList(s.url);
    if (!page.items.length) throw new Error("목록에서 링크를 찾지 못했어요. 스크립트로 불러오는 사이트일 수 있어요");

    const known = new Set(s.knownLinks);
    const fresh = page.items.filter((i) => !known.has(i.key));
    const picks = fresh.length ? await pickEvents(page, fresh) : [];
    if (!known.size && !picks.length) throw new Error("이 페이지에서 행사를 찾지 못했어요. 행사 목록이 바로 보이는 주소인지 확인해 주세요");

    const plan = planCheck(fresh, picks, kstDateString(now));
    const keyOf = new Map(fresh.map((i) => [i.url, i.key]));
    const tries = (url: string) => s.failedLinks.filter((k) => k === keyOf.get(url)).length;
    // 전에 실패한 행사가 새 행사 자리를 차지하지 않게 뒤로
    const todo = [...plan.todo].sort((a, b) => tries(a.url) - tries(b.url));

    const settled = [...plan.settled];
    const failedNow: string[] = [];
    let error: string | null = null;
    for (const c of todo.slice(0, EVENTS_PER_CHECK)) {
      const key = keyOf.get(c.url)!;
      const r = await importEvent({ companyId: s.companyId, id: null, sourceId: s.id }, c.url, now);
      if (r.kind === "llm") {
        // 이 페이지만의 문제일 수도 있어 실패로 세고 멈춘다 (LLM 전체가 안 되면 pickEvents에서 이미 멈춘다)
        failedNow.push(key);
        error = r.message;
        break;
      }
      if (r.kind === "failed") failedNow.push(key);
      else settled.push(key);
      if (r.kind === "saved") created++;
    }

    const { failed, dropped } = nextFailures(s.failedLinks, failedNow, settled);
    const done = [...settled, ...dropped];
    const doneSet = new Set(done);
    const pending = todo.filter((c) => !doneSet.has(keyOf.get(c.url)!)).length;
    const note = [
      `새 행사 ${created}개`,
      dropped.length ? `${dropped.length}개는 ${MAX_TRIES}번 열지 못해 건너뜀` : null,
      pending ? `${pending}개는 다음 확인 때` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    await finish({ knownLinks: [...known, ...done.filter((k) => !known.has(k))].slice(-KNOWN_MAX), failedLinks: failed, lastError: error, lastNote: note });
    return { name: s.name, ok: !error, created, note: error ? `${error} (${note})` : note };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    // DB 오류 원문은 화면에 두지 않는다
    const shown = e instanceof SourceError || (e instanceof Error && e.constructor === Error) ? error.slice(0, 300) : "확인하지 못했어요. 다음에 다시 해요";
    if (shown !== error) console.error("[event-source]", e);
    await finish({ lastError: shown });
    return { name: s.name, ok: false, created, note: shown };
  }
}

export const BIZINFO_NO_KEY = "기업마당 키(BIZINFO_API_KEY)가 없어요. 회사 프로필 → 연결 키에서 넣어 주세요";

/**
 * 기업마당 행사정보 API: 전체를 받아 처음 보는 행사만 규칙으로 거르고 API 값으로 바로 저장한다(LLM 없음).
 * 거른 것·저장한 것·이미 있는 것은 knownLinks에, 상한을 넘은 것은 다음 확인 때
 */
async function checkBizinfo(s: { id: string; companyId: string; knownLinks: string[] }, now: Date) {
  const key = secret("BIZINFO_API_KEY");
  if (!key) throw new Error(BIZINFO_NO_KEY);
  const [{ events }, company] = await Promise.all([
    fetchBizinfoEvents(key),
    prisma.company.findUnique({ where: { id: s.companyId }, select: { region: true } }),
  ]);
  const known = new Set(s.knownLinks);
  const plan = planBizinfoEvents(events, { known, today: kstDayStart(now), companyRegion: company?.region ?? null });
  let created = 0;
  let existing = 0;
  const settled = plan.skipped.map((x) => x.id);
  for (const e of plan.save) {
    const r = await createEvent({ companyId: s.companyId, id: null, sourceId: s.id }, e.input, [e.option], e.sourceText);
    if (r.ok) created++;
    else existing++;
    settled.push(e.id);
  }
  const count = (reason: string) => plan.skipped.filter((x) => x.reason === reason).length;
  const note = [
    `새 행사 ${created}개`,
    existing ? `${existing}개는 이미 있음` : null,
    count("far") ? `먼 지역 ${count("far")}개 뺌` : null,
    count("ended") + count("closed") ? `끝났거나 접수가 끝난 ${count("ended") + count("closed")}개 뺌` : null,
    plan.later ? `${plan.later}개는 다음 확인 때` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return { created, note, knownLinks: [...known, ...settled.filter((k) => !known.has(k))].slice(-KNOWN_MAX) };
}

/** 켜 둔 행사 모음을 차례로 확인. 하나가 실패해도 다음을 계속한다 */
export async function checkAllEventSources(now?: Date): Promise<EventSourceCheck[]> {
  const rows = await prisma.eventSource.findMany({ where: { enabled: true }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } });
  const out: EventSourceCheck[] = [];
  for (const r of rows) {
    out.push(
      await checkEventSource(r.id, { now }).catch((e) => {
        console.error("[event-source]", e);
        return { name: r.name, ok: false, created: 0, note: "확인하지 못했어요" };
      }),
    );
  }
  return out;
}
