// 기업마당 행사정보 API (M6 3단계). 명세: docs/sources/bizinfo-event.md
// 페이지를 다시 읽지 않고 API 값으로 바로 저장한다. 거르는 건 규칙만(LLM 없음), 애매하면 넣는다.
// server-only를 붙이지 않는다: 워커·pnpm sync에서도 쓴다
import { isReachableRegion, looksOnline } from "@/lib/eventFit";
import { normalizeRegion, type Region } from "@/lib/region";
import { parseKstDate, parseKstRange } from "@/server/sources/dates";
import { cleanText } from "@/server/sources/text";
import { SourceError } from "@/server/sources/types";
import { cleanEventUrl } from "./eventPage";
import type { EventInput, EventOptionInput } from "./store";

export const BIZINFO_EVENT_URL = "https://www.bizinfo.go.kr/uss/rss/bizinfoEventApi.do";
/** 한 번 확인할 때 새로 넣는 행사 수. 넘친 것은 다음 확인 때 (하루에 검토 전이 넘치지 않게) */
export const BIZINFO_EVENTS_PER_CHECK = 20;

type Item = Record<string, unknown>;

export const PLACE_CHECK = "장소 확인 필요 (기업마당 행사정보에는 장소 칸이 없어요)";
export const DEADLINE_CHECK = "신청 마감 확인 필요 (접수기간이 없어요)";

export type BizinfoEvent = {
  id: string;
  /** 지역을 알 수 있으면 그 지역들. 전국·모름이면 빈 배열 */
  regions: Region[];
  online: boolean;
  /** 행사 마지막 날 (하루면 시작일). 모르면 null */
  lastDay: Date | null;
  applyEnd: Date | null;
  input: EventInput;
  option: EventOptionInput;
  sourceText: string | null;
};

/**
 * JSON 응답에서 행사 배열을 찾는다. 명세에 최상위 모양이 없어서 최상위 배열, 아니면 seq·eventInfoId를 가진 객체 배열.
 * 실제 응답을 받으면 여기를 좁힌다 (fixtures/events/bizinfo-live-*.json)
 */
export function extractBizinfoEventItems(body: unknown): Item[] {
  const isItems = (v: unknown): v is Item[] =>
    Array.isArray(v) && (v.length === 0 || (typeof v[0] === "object" && v[0] !== null && ("seq" in v[0] || "eventInfoId" in v[0])));
  if (isItems(body)) return body;
  if (body && typeof body === "object") {
    for (const v of Object.values(body)) if (isItems(v)) return v;
  }
  throw new SourceError("bizinfo", "응답에서 행사 목록을 찾지 못했어요");
}

/** 같은 값이 다른 이름으로도 온다 (명세의 "필수 아님" 칸). 앞의 이름을 먼저 */
const pick = (item: Item, ...keys: string[]) => {
  for (const k of keys) {
    const v = cleanText(item[k]);
    if (v) return v;
  }
  return null;
};

const dot = (d: Date) => {
  const k = new Date(d.getTime() + 9 * 3600e3);
  return `${k.getUTCFullYear()}.${String(k.getUTCMonth() + 1).padStart(2, "0")}.${String(k.getUTCDate()).padStart(2, "0")}`;
};

/** "20220413 ~ 20220413" 같은 기간. 범위가 아니면 날짜 하나로 본다 */
function range(text: string | null): { start: Date | null; end: Date | null } {
  if (!text) return { start: null, end: null };
  const r = parseKstRange(text);
  if (r.start || r.end) return r;
  const one = parseKstDate(text);
  return { start: one, end: one };
}

function url(raw: string | null): string | null {
  if (!raw) return null;
  try {
    return cleanEventUrl(raw);
  } catch {
    return null;
  }
}

/** 지역: areaNm → 제목 앞 [지역] → 해시태그 순서. 전국이면 빈 배열 */
export function bizinfoEventRegions(item: Item, title: string): Region[] {
  const area = pick(item, "areaNm");
  const fromList = (s: string) => [...new Set(s.split(/[,·/\s]+/).flatMap((p) => normalizeRegion(p) ?? []))];
  if (area) return /전국/.test(area) ? [] : fromList(area);
  const head = title.match(/^\s*\[([^\]]+)\]/)?.[1];
  if (head) return /전국/.test(head) ? [] : fromList(head);
  const tags = pick(item, "hashTags");
  return tags ? fromList(tags.replace(/전남광주/g, "전남,광주")) : [];
}

export function parseBizinfoEvent(item: Item): BizinfoEvent | null {
  const id = pick(item, "seq", "eventInfoId");
  const title = pick(item, "title", "nttNm");
  if (!id || !title) return null;

  const periodText = pick(item, "eventPeriod", "BeginEndDe");
  const period = range(periodText);
  const start = period.start ?? period.end;
  const end = period.end && start && period.end.getTime() !== start.getTime() ? period.end : null;
  const applyText = pick(item, "rceptPd");
  const apply = range(applyText);

  const type = pick(item, "eventType", "eventInfoTyNm");
  const body = pick(item, "description", "nttCn");
  const organizer = pick(item, "originOrg", "originEngnNm");
  const origin = url(pick(item, "originUrl", "originUrlAdres"));
  const page = origin ?? url(pick(item, "bizinfoUrl"));
  const regions = bizinfoEventRegions(item, title);
  const summary = [type, body].filter(Boolean).join(" · ").slice(0, 600) || null;

  return {
    id,
    regions,
    online: looksOnline(`${title} ${body ?? ""}`),
    lastDay: end ?? start,
    applyEnd: apply.end,
    input: {
      title: title.slice(0, 300),
      organizer,
      startDate: start,
      endDate: end,
      dateText: start ? (end ? `${dot(start)} ~ ${dot(end)}` : dot(start)) : periodText,
      venue: null,
      region: regions.length === 1 ? regions[0] : null,
      target: null,
      summary,
      url: page,
      checks: [PLACE_CHECK, ...(apply.end ? [] : [DEADLINE_CHECK])],
    },
    option: {
      id: null,
      kind: "visit",
      label: "신청",
      applyEnd: apply.end,
      applyText: apply.end ? null : applyText,
      applyUrl: origin,
      note: null,
    },
    sourceText: body,
  };
}

export function parseBizinfoEvents(body: unknown): BizinfoEvent[] {
  return extractBizinfoEventItems(body)
    .map(parseBizinfoEvent)
    .filter((x): x is BizinfoEvent => x !== null);
}

export type BizinfoSkip = "ended" | "closed" | "far";
export type BizinfoPlan = { save: BizinfoEvent[]; skipped: { id: string; reason: BizinfoSkip }[]; later: number };

/** 왜 넣지 않는지. 넣을 행사면 null. today = 오늘 KST 자정 */
export function skipReason(e: BizinfoEvent, today: Date, companyRegion: string | null): BizinfoSkip | null {
  if (e.lastDay && e.lastDay < today) return "ended";
  if (e.applyEnd && e.applyEnd < today) return "closed";
  if (!e.online && e.regions.length && !e.regions.some((r) => isReachableRegion(companyRegion, r))) return "far";
  return null;
}

/**
 * 처음 보는 행사만 규칙으로 거른다. 거른 것(끝남·접수 끝·먼 지역)은 판단이 끝난 것으로 보고,
 * 넣을 행사는 행사일이 가까운 순으로 max개까지. 나머지(later)는 knownLinks에 넣지 않아 다음 확인 때 다시 본다
 */
export function planBizinfoEvents(
  events: BizinfoEvent[],
  opts: { known: Set<string>; today: Date; companyRegion: string | null; max?: number },
): BizinfoPlan {
  const seen = new Set<string>();
  const fresh = events.filter((e) => !opts.known.has(e.id) && !seen.has(e.id) && seen.add(e.id));
  const skipped: BizinfoPlan["skipped"] = [];
  const keep: BizinfoEvent[] = [];
  for (const e of fresh) {
    const reason = skipReason(e, opts.today, opts.companyRegion);
    if (reason) skipped.push({ id: e.id, reason });
    else keep.push(e);
  }
  const t = (e: BizinfoEvent) => e.input.startDate?.getTime() ?? Infinity;
  keep.sort((a, b) => t(a) - t(b));
  const max = opts.max ?? BIZINFO_EVENTS_PER_CHECK;
  return { save: keep.slice(0, max), skipped, later: Math.max(0, keep.length - max) };
}

/** 행사 전체를 가져온다 (원본 응답도 돌려줘서 fixture 저장에 쓴다) */
export async function fetchBizinfoEvents(apiKey: string, { count = 0 } = {}): Promise<{ body: unknown; events: BizinfoEvent[] }> {
  const u = new URL(BIZINFO_EVENT_URL);
  u.searchParams.set("crtfcKey", apiKey);
  u.searchParams.set("dataType", "json");
  u.searchParams.set("searchCnt", String(count)); // 0 = 전체

  const res = await fetch(u, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new SourceError("bizinfo", `기업마당 행사 API HTTP ${res.status}`);
  const text = await res.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    // 지원사업 API는 키 오류를 RSS XML의 reqErr로 준다. 행사 API도 같다고 보고 읽는다 (실제 응답으로 확인 필요)
    const err = text.match(/<reqErr>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/reqErr>/)?.[1];
    throw new SourceError("bizinfo", err?.trim() || "기업마당 행사 API가 JSON이 아닌 응답을 줬어요");
  }
  const reqErr = (body as { reqErr?: unknown } | null)?.reqErr;
  if (typeof reqErr === "string" && reqErr.trim()) throw new SourceError("bizinfo", reqErr.trim());
  return { body, events: parseBizinfoEvents(body) };
}
