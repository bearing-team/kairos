// 목록에서 찾은 행사 하나: 상세를 읽어 "검토 전"으로 저장. 화면(고른 행사)과 매일 확인(sources.ts)이 같이 쓴다
// server-only를 붙이지 않는다: 워커에서도 쓴다
import { kstDayStart } from "@/lib/kst";
import { parseKstDate } from "@/server/sources/dates";
import { extractEvent, type EventExtractResult } from "./extract";
import { createEvent, savedEventUrls, type EventCreator } from "./store";

/**
 * rejected: 행사가 아니거나 끝남 (다시 볼 필요 없음)
 * failed: 페이지를 열지 못함, llm: 자동 정리 실패 (둘 다 다시 하면 될 수 있음)
 */
export type ImportOutcome = { kind: "saved" | "existing"; id: string } | { kind: "rejected" | "failed" | "llm"; message: string };

/** url은 cleanEventUrl()을 거친 값. DB 오류는 던진다 */
export async function importEvent(me: EventCreator, url: string, now = new Date()): Promise<ImportOutcome> {
  const saved = (await savedEventUrls(me, [url], now))[url];
  if (saved) return { kind: "existing", id: saved };

  let extracted: EventExtractResult;
  try {
    extracted = await extractEvent(url, null, { auto: true });
  } catch (e) {
    return { kind: "failed", message: e instanceof Error ? e.message : "행사 페이지를 읽지 못했어요" };
  }
  const { fields: f, notes, isEvent } = extracted;
  if (isEvent === null) return { kind: "llm", message: notes.at(-1) ?? "자동 정리를 못 했어요" };
  if (!isEvent || !f.title) return { kind: "rejected", message: "행사 안내로 읽지 못했어요" };
  const startDate = f.startDate ? parseKstDate(f.startDate) : null;
  const endDate = f.endDate ? parseKstDate(f.endDate) : null;
  const last = endDate ?? startDate;
  if (last && last < kstDayStart(now)) return { kind: "rejected", message: "이미 끝난 행사예요" };

  const { options, checks, ...rest } = f;
  const r = await createEvent(
    me,
    { ...rest, title: f.title.slice(0, 300), startDate, endDate, url, checks: [...notes, ...checks] },
    options.map((o) => ({ ...o, id: null, applyEnd: o.applyEnd ? parseKstDate(o.applyEnd) : null })),
    null,
  );
  if (r.ok) return { kind: "saved", id: r.id };
  return r.existingId ? { kind: "existing", id: r.existingId } : { kind: "failed", message: r.message };
}
