// server-only를 붙이지 않는다: 매일 확인(sources.ts)을 워커에서도 쓴다
import { Prisma } from "@/generated/prisma/client";
import { checkEventTransition, eventDedupeKey, nextDeadline, type EventOptionKind, type EventStatus } from "@/lib/events";
import { kstDateString, kstDayStart } from "@/lib/kst";
import { prisma } from "@/server/db";
import type { CurrentUser } from "@/server/session";

export type EventResult = { ok: true; id: string } | { ok: false; message: string; existingId?: string };

export type EventInput = {
  title: string;
  organizer: string | null;
  startDate: Date | null;
  endDate: Date | null;
  dateText: string | null;
  venue: string | null;
  region: string | null;
  target: string | null;
  summary: string | null;
  url: string | null;
  checks: string[];
};
export type EventOptionInput = {
  id: string | null;
  kind: EventOptionKind;
  label: string;
  applyEnd: Date | null;
  applyText: string | null;
  applyUrl: string | null;
  note: string | null;
};

export const EVENT_TABS = ["pending", "going", "all", "past"] as const;
export type EventTab = (typeof EVENT_TABS)[number];

const NOT_FOUND = { ok: false, message: "행사를 찾지 못했어요" } as const;

function tabWhere(companyId: string, tab: EventTab, now: Date): Prisma.EventWhereInput {
  const today = kstDayStart(now);
  if (tab === "past") return { companyId, OR: [{ endDate: { lt: today } }, { endDate: null, startDate: { lt: today } }] };
  return {
    companyId,
    OR: [{ startDate: null }, { endDate: { gte: today } }, { endDate: null, startDate: { gte: today } }],
    ...(tab === "pending" ? { status: "pending" as const } : tab === "going" ? { status: { in: ["going", "registered"] as EventStatus[] } } : {}),
  };
}

export async function listEvents(me: CurrentUser, tab: EventTab, now: Date) {
  const [rows, ...counts] = await Promise.all([
    prisma.event.findMany({
      where: tabWhere(me.companyId, tab, now),
      orderBy: [{ startDate: { sort: tab === "past" ? "desc" : "asc", nulls: "last" } }, { createdAt: "desc" }],
      take: 200,
      include: { options: { select: { applyEnd: true, applyText: true, selected: true } } },
    }),
    ...EVENT_TABS.map((t) => prisma.event.count({ where: tabWhere(me.companyId, t, now) })),
  ]);
  return { rows, counts: Object.fromEntries(EVENT_TABS.map((t, i) => [t, counts[i]])) as Record<EventTab, number> };
}
export type EventRowData = Awaited<ReturnType<typeof listEvents>>["rows"][number];

const DAY = 86_400_000;
const ATTENTION_MAX = 5;

/**
 * 목록 위 "먼저 챙길 일": 신청 마감이 7일 안 남은 검토 전·갈 예정 행사(고른 방식이 있으면 그 방식 기준),
 * 끝났는데 다녀왔는지 정하지 않은 행사
 */
export async function eventAttention(me: CurrentUser, now: Date) {
  const today = kstDayStart(now);
  const [soon, ended] = await Promise.all([
    prisma.event.findMany({
      where: {
        ...tabWhere(me.companyId, "all", now),
        status: { in: ["pending", "going"] },
        options: { some: { applyEnd: { gte: today, lt: new Date(today.getTime() + 8 * DAY) } } },
      },
      select: { id: true, title: true, status: true, options: { select: { label: true, applyEnd: true, applyText: true, selected: true } } },
    }),
    prisma.event.findMany({
      where: { ...tabWhere(me.companyId, "past", now), status: { in: ["going", "registered"] } },
      orderBy: [{ startDate: "desc" }],
      take: ATTENTION_MAX + 1,
      select: { id: true, title: true, startDate: true, endDate: true },
    }),
  ]);
  const deadlines = soon
    .flatMap((e) => {
      const d = nextDeadline(e.options, now);
      if (d.kind !== "date" || !d.urgent) return [];
      const option = e.options.find((o) => o.applyEnd?.getTime() === d.date.getTime() && (o.selected || !e.options.some((x) => x.selected)));
      return [{ id: e.id, title: e.title, status: e.status, deadline: d, option: option?.label ?? null }];
    })
    .sort((a, b) => a.deadline.daysLeft - b.deadline.daysLeft)
    .slice(0, ATTENTION_MAX);
  return { deadlines, ended: ended.slice(0, ATTENTION_MAX), moreEnded: ended.length > ATTENTION_MAX };
}

export function getEvent(me: CurrentUser, id: string) {
  return prisma.event.findFirst({
    where: { id, companyId: me.companyId },
    include: {
      options: { orderBy: { order: "asc" } },
      source: { select: { name: true } },
      logs: { orderBy: { createdAt: "desc" }, take: 20, include: { user: { select: { name: true, email: true } } } },
    },
  });
}

/** 행사를 넣는 쪽. 매일 확인은 사람이 없어 id가 null이고 sourceId가 있다 */
export type EventCreator = { companyId: string; id: string | null; sourceId?: string };

/** 같은 제목·시작일의 행사가 이미 있으면 저장하지 않고 그 행사를 알려 준다 */
async function duplicate(me: { companyId: string }, dedupeKey: string): Promise<EventResult> {
  const found = await prisma.event.findUnique({ where: { companyId_dedupeKey: { companyId: me.companyId, dedupeKey } }, select: { id: true } });
  return { ok: false, message: "같은 이름과 날짜의 행사가 이미 있어요", existingId: found?.id };
}

const keyOf = (input: EventInput) => eventDedupeKey(input.title, input.startDate ? kstDateString(input.startDate) : null);
const isDuplicate = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

export async function createEvent(me: EventCreator, input: EventInput, options: EventOptionInput[], sourceText: string | null): Promise<EventResult> {
  const dedupeKey = keyOf(input);
  try {
    const created = await prisma.event.create({
      data: {
        ...input,
        companyId: me.companyId,
        dedupeKey,
        sourceText,
        createdById: me.id,
        sourceId: me.sourceId,
        options: { create: options.map(({ id: _id, ...o }, order) => ({ ...o, order })) },
        logs: { create: { to: "pending", userId: me.id } },
      },
      select: { id: true },
    });
    return { ok: true, id: created.id };
  } catch (e) {
    if (isDuplicate(e)) return duplicate(me, dedupeKey);
    throw e;
  }
}

/**
 * 고칠 때 이미 있던 참가 방식은 그대로 갱신해서 "신청할 방식" 선택이 남게 한다.
 * version은 폼을 열었을 때의 값. 그 사이 바뀌었으면 아무것도 저장하지 않는다
 */
export async function updateEvent(me: CurrentUser, id: string, version: number, input: EventInput, options: EventOptionInput[]): Promise<EventResult> {
  const event = await prisma.event.findFirst({ where: { id, companyId: me.companyId }, select: { options: { select: { id: true } } } });
  if (!event) return NOT_FOUND;
  const existing = new Set(event.options.map((o) => o.id));
  const kept = options.flatMap((o) => (o.id && existing.has(o.id) ? [o.id] : []));
  if (new Set(kept).size !== kept.length) return { ok: false, message: "참가 방식을 다시 확인해 주세요" };
  const dedupeKey = keyOf(input);
  try {
    const saved = await prisma.$transaction(async (tx) => {
      const n = await tx.event.updateMany({ where: { id, companyId: me.companyId, version }, data: { ...input, dedupeKey, version: { increment: 1 } } });
      if (!n.count) return false;
      await tx.eventOption.deleteMany({ where: { eventId: id, id: { notIn: kept } } });
      for (const [order, { id: optionId, ...o }] of options.entries()) {
        if (optionId && existing.has(optionId)) await tx.eventOption.update({ where: { id: optionId }, data: { ...o, order } });
        else await tx.eventOption.create({ data: { ...o, order, eventId: id } });
      }
      return true;
    });
    return saved ? { ok: true, id } : { ok: false, message: "그 사이 행사 정보가 바뀌었어요. 새로고침한 뒤 다시 고쳐 주세요" };
  } catch (e) {
    if (isDuplicate(e)) return duplicate(me, dedupeKey);
    throw e;
  }
}

/** 상태는 여기서만 바꾸고 기록을 남긴다 */
export async function setEventStatus(me: CurrentUser, id: string, to: EventStatus, reason: string | null): Promise<EventResult> {
  const event = await prisma.event.findFirst({ where: { id, companyId: me.companyId }, select: { status: true, startDate: true } });
  if (!event) return NOT_FOUND;
  const check = checkEventTransition(event.status, to, event.startDate, new Date(), reason);
  if (!check.ok) return check;
  const changed = await prisma.$transaction(async (tx) => {
    // 그 사이 다른 사람이 바꿨으면 덮어쓰지 않는다
    const n = await tx.event.updateMany({ where: { id, status: event.status }, data: { status: to } });
    if (n.count) await tx.eventLog.create({ data: { eventId: id, from: event.status, to, reason: to === "skipped" ? reason : null, userId: me.id } });
    return n.count;
  });
  return changed ? { ok: true, id } : { ok: false, message: "그 사이 상태가 바뀌었어요. 새로고침해 주세요" };
}

export async function setEventAttendees(me: CurrentUser, id: string, userIds: string[]): Promise<EventResult> {
  const ids = [...new Set(userIds)];
  const members = await prisma.user.count({ where: { id: { in: ids }, companyId: me.companyId, passwordHash: { not: null } } });
  if (members !== ids.length) return { ok: false, message: "같은 회사 구성원만 고를 수 있어요" };
  const n = await prisma.event.updateMany({ where: { id, companyId: me.companyId }, data: { attendeeIds: ids } });
  return n.count ? { ok: true, id } : NOT_FOUND;
}

export async function setEventOptionSelected(me: CurrentUser, id: string, optionId: string, selected: boolean): Promise<EventResult> {
  const n = await prisma.eventOption.updateMany({ where: { id: optionId, eventId: id, event: { companyId: me.companyId } }, data: { selected } });
  return n.count ? { ok: true, id } : { ok: false, message: "참가 방식을 찾지 못했어요" };
}

export async function setEventMemo(me: CurrentUser, id: string, memo: string | null): Promise<EventResult> {
  const n = await prisma.event.updateMany({ where: { id, companyId: me.companyId }, data: { memo } });
  return n.count ? { ok: true, id } : NOT_FOUND;
}

/** 주소로 이미 저장한 행사 (끝난 행사는 빼고: 매년 같은 주소를 쓰는 행사가 있다). 주소 → 행사 id */
export async function savedEventUrls(me: { companyId: string }, urls: string[], now: Date): Promise<Record<string, string>> {
  const rows = await prisma.event.findMany({ where: { ...tabWhere(me.companyId, "all", now), url: { in: urls } }, select: { id: true, url: true } });
  return Object.fromEntries(rows.flatMap((r) => (r.url ? [[r.url, r.id]] : [])));
}

export function listEventSources(me: CurrentUser) {
  return prisma.eventSource.findMany({
    where: { companyId: me.companyId },
    orderBy: { createdAt: "asc" },
    select: { id: true, kind: true, name: true, url: true, enabled: true, checkingAt: true, lastCheckedAt: true, lastError: true, lastNote: true, _count: { select: { events: true } } },
  });
}
export type EventSourceRow = Awaited<ReturnType<typeof listEventSources>>[number];
