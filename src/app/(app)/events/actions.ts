"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { EVENT_OPTION_KINDS, isEventStatus } from "@/lib/events";
import { cleanEventUrl } from "@/server/events/eventPage";
import { extractEvent, type EventExtractResult } from "@/server/events/extract";
import { createEvent, setEventAttendees, setEventMemo, setEventOptionSelected, setEventStatus, updateEvent, type EventResult } from "@/server/events/store";
import { requireUser } from "@/server/session";
import { parseKstDate } from "@/server/sources/dates";

const NOTICE_MAX = 40_000;

// ── 읽어오기 ─────────────────────────────

/** key는 읽을 때마다 새로 만든다 (같은 주소를 다시 읽어도 확인 폼이 새 값으로 바뀌게) */
export type ReadEventState = { ok: true; key: string; result: EventExtractResult } | { ok: false; message: string } | null;

export async function readEvent(_prev: ReadEventState, fd: FormData): Promise<ReadEventState> {
  await requireUser();
  const rawUrl = String(fd.get("url") ?? "").trim();
  const notice = String(fd.get("notice") ?? "").replace(/\r\n/g, "\n").trim();
  if (!rawUrl && !notice) return { ok: false, message: "행사 주소나 안내문을 넣어 주세요" };
  if (notice.length > NOTICE_MAX) return { ok: false, message: `안내문은 ${NOTICE_MAX.toLocaleString("ko-KR")}자까지 넣을 수 있어요` };
  let url: string | null = null;
  if (rawUrl) {
    try {
      url = cleanEventUrl(rawUrl);
    } catch {
      return { ok: false, message: "올바른 주소를 넣어 주세요 (https://로 시작)" };
    }
  }
  try {
    return { ok: true, key: crypto.randomUUID(), result: await extractEvent(url, notice || null) };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "행사를 읽지 못했어요" };
  }
}

// ── 저장 ─────────────────────────────

const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `${max}자까지 쓸 수 있어요`)
    .transform((v) => v || null);

const date = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (!v) return null;
    const d = parseKstDate(v);
    if (d) return d;
    ctx.addIssue({ code: "custom", message: "날짜 형식이 맞지 않아요" });
    return z.NEVER;
  });

// 화면에서 링크로 열리므로 http(s)만 저장한다
const link = z
  .string()
  .trim()
  .max(2000, "주소가 너무 길어요")
  .transform((v, ctx) => {
    if (!v) return null;
    try {
      return cleanEventUrl(v);
    } catch {
      ctx.addIssue({ code: "custom", message: "https://로 시작하는 주소를 넣어 주세요" });
      return z.NEVER;
    }
  });

const EventSchema = z.object({
  title: z.string().trim().min(1, "행사명을 입력해 주세요").max(300, "300자까지 쓸 수 있어요"),
  organizer: opt(300),
  startDate: date,
  endDate: date,
  dateText: opt(300),
  venue: opt(500),
  region: opt(20),
  target: opt(2000),
  summary: opt(5000),
  url: link,
  checks: z
    .string()
    .max(2000, "2000자까지 쓸 수 있어요")
    .transform((v) => v.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 10)),
});

const OptionsSchema = z
  .array(
    z.object({
      id: z.string().nullable(),
      kind: z.enum(EVENT_OPTION_KINDS),
      label: z.string().trim().min(1, "참가 방식 이름을 입력해 주세요").max(200, "참가 방식 이름은 200자까지 쓸 수 있어요"),
      applyEnd: date,
      applyText: opt(300),
      applyUrl: link,
      note: opt(1000),
    }),
  )
  .max(10, "참가 방식은 10개까지 넣을 수 있어요");

export type SaveEventState = { ok: false; message: string; errors?: Record<string, string>; existingId?: string } | null;

/** target이 있으면 그 행사를 고치고(version = 폼을 열었을 때 값), 없으면 새로 저장 */
export async function saveEvent(target: { id: string; version: number } | null, _prev: SaveEventState, fd: FormData): Promise<SaveEventState> {
  const me = await requireUser();
  const parsed = EventSchema.safeParse(Object.fromEntries(Object.keys(EventSchema.shape).map((k) => [k, String(fd.get(k) ?? "").replace(/\r\n/g, "\n")])));
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message;
    return { ok: false, message: "입력값을 확인해 주세요", errors };
  }
  let rawOptions: unknown;
  try {
    rawOptions = JSON.parse(String(fd.get("options") ?? "[]"));
  } catch {
    return { ok: false, message: "참가 방식을 읽지 못했어요" };
  }
  const options = OptionsSchema.safeParse(rawOptions);
  if (!options.success) return { ok: false, message: "입력값을 확인해 주세요", errors: { options: options.error.issues[0].message } };

  const d = parsed.data;
  if (d.endDate && !d.startDate) return { ok: false, message: "입력값을 확인해 주세요", errors: { startDate: "시작일을 먼저 넣어 주세요" } };
  if (d.startDate && d.endDate && d.endDate < d.startDate) return { ok: false, message: "입력값을 확인해 주세요", errors: { endDate: "마지막 날이 시작일보다 빨라요" } };
  const input = { ...d, endDate: d.endDate && d.startDate && d.endDate > d.startDate ? d.endDate : null };

  const checked = z.object({ id: z.string(), version: z.number().int() }).nullable().safeParse(target);
  if (!checked.success) return { ok: false, message: "새로고침한 뒤 다시 고쳐 주세요" };
  const r = checked.data
    ? await updateEvent(me, checked.data.id, checked.data.version, input, options.data)
    : await createEvent(me, input, options.data, String(fd.get("sourceText") ?? "").replace(/\r\n/g, "\n").trim().slice(0, NOTICE_MAX) || null);
  if (!r.ok) return r;
  revalidatePath("/", "layout");
  redirect(`/events/${r.id}`);
}

// ── 상세 화면에서 바꾸기 ─────────────────────────────

export type EventActionState = { ok: boolean; message: string };

function done(r: EventResult, message: string): EventActionState {
  if (!r.ok) return { ok: false, message: r.message };
  revalidatePath("/", "layout");
  return { ok: true, message };
}

export async function changeEventStatus(id: string, to: string, reason?: string): Promise<EventActionState> {
  const me = await requireUser();
  if (!isEventStatus(to)) return { ok: false, message: "없는 상태예요" };
  return done(await setEventStatus(me, id, to, reason?.trim().slice(0, 500) || null), "상태를 바꿨어요");
}

export async function saveAttendees(id: string, userIds: string[]): Promise<EventActionState> {
  const me = await requireUser();
  const ids = z.array(z.string()).max(50).safeParse(userIds);
  if (!ids.success) return { ok: false, message: "참석자를 다시 골라 주세요" };
  return done(await setEventAttendees(me, id, ids.data), "참석자를 바꿨어요");
}

export async function selectEventOption(id: string, optionId: string, selected: boolean): Promise<EventActionState> {
  const me = await requireUser();
  return done(await setEventOptionSelected(me, id, optionId, selected === true), "참가 방식을 바꿨어요");
}

export async function saveEventMemo(id: string, memo: string): Promise<EventActionState> {
  const me = await requireUser();
  return done(await setEventMemo(me, id, String(memo).trim().slice(0, 5000) || null), "메모를 저장했어요");
}
