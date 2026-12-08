// 뉴스레터의 행사 줄 → 행사 (M6 3단계). 줄에 있는 값(제목·기관·날짜·시간·링크)만 쓰고 페이지는 읽지 않는다.
// 장소·신청 방법은 확인할 점으로 남기고, 사람이 행사 페이지를 보고 고친다.
// server-only를 붙이지 않는다: 뉴스레터 붙여 넣기(sources/newsletter.ts)가 tsx에서도 쓰인다
import { eventDedupeKey } from "@/lib/events";
import { parseKstDate } from "@/server/sources/dates";
import { prisma } from "@/server/db";
import { cleanEventUrl } from "./eventPage";
import { createEvent, type EventCreator, type EventInput, type EventOptionInput, type EventResult } from "./store";

export const NEWSLETTER_EVENT_CHECK = "뉴스레터 줄에서 옮겼어요. 장소·신청 방법은 행사 페이지에서 확인해 주세요";

/** 행사로 옮길 때 쓰는 줄의 값 (NewsletterItem과 같은 이름) */
export type NewsletterEventLine = {
  title: string;
  text: string;
  organization: string | null;
  date: string | null; // 행사일 YYYY-MM-DD
  endDate: string | null;
  time: string | null;
  href: string | null;
  section?: string | null;
};

const dot = (ymd: string) => ymd.replace(/-/g, ".");

function url(raw: string | null): string | null {
  if (!raw) return null;
  try {
    return cleanEventUrl(raw);
  } catch {
    return null;
  }
}

export function newsletterEventInput(line: NewsletterEventLine): { input: EventInput; options: EventOptionInput[]; sourceText: string } {
  const start = line.date ? parseKstDate(line.date) : null;
  const end = line.endDate ? parseKstDate(line.endDate) : null;
  const page = url(line.href);
  const dateText = line.date ? `${dot(line.date)}${line.endDate && line.endDate !== line.date ? ` ~ ${dot(line.endDate)}` : ""}${line.time ? ` ${line.time}` : ""}` : line.time;
  return {
    input: {
      title: (line.title || line.text).slice(0, 300),
      organizer: line.organization,
      startDate: start,
      endDate: end && start && end.getTime() !== start.getTime() ? end : null,
      dateText: dateText || null,
      venue: null,
      region: null,
      target: null,
      summary: line.text.slice(0, 600) || null,
      url: page,
      checks: [NEWSLETTER_EVENT_CHECK],
    },
    // 참가 방식을 모르니 하나만 두고 마감은 비운다 (상세에서 "신청 마감 확인 필요"로 보임)
    options: [{ id: null, kind: "visit", label: "참가", applyEnd: null, applyText: null, applyUrl: page, note: null }],
    sourceText: line.text,
  };
}

/** 줄 하나를 행사로. 같은 제목·날짜의 행사가 이미 있으면 그 행사를 가리킨다 */
export async function saveNewsletterEvent(me: EventCreator, line: NewsletterEventLine): Promise<{ id: string | null; created: boolean }> {
  const { input, options, sourceText } = newsletterEventInput(line);
  const r = await createEvent(me, input, options, sourceText);
  return r.ok ? { id: r.id, created: true } : { id: r.existingId ?? null, created: false };
}

/** 공고의 접수 기간 표시("행사 2026.12.16 ~ 2026.12.17 14:00")에서 행사일을 되읽는다 (뉴스레터 공고는 행사 시작일을 따로 두지 않았음) */
export function eventDatesFromPeriod(text: string | null): { date: string | null; endDate: string | null } {
  const m = text?.match(/^행사\s+(\d{4})\.(\d{2})\.(\d{2})(?:\s*~\s*(\d{4})\.(\d{2})\.(\d{2}))?/);
  if (!m) return { date: null, endDate: null };
  return { date: `${m[1]}-${m[2]}-${m[3]}`, endDate: m[4] ? `${m[4]}-${m[5]}-${m[6]}` : null };
}

/** 이미 공고로 들어온 뉴스레터 행사 줄 → 행사. 공고는 그대로 둔다 (소식으로 분류돼 공고 목록·점수에서 빠져 있음) */
export async function moveNewsletterAnnouncement(me: EventCreator, announcementId: string): Promise<EventResult> {
  const a = await prisma.announcement.findFirst({
    where: { id: announcementId, source: "newsletter", category: "행사", recordOnly: false },
    select: { title: true, organization: true, url: true, summary: true, applyPeriodText: true, raw: true },
  });
  if (!a) return { ok: false, message: "뉴스레터의 행사 줄만 행사로 옮길 수 있어요" };
  const raw = (a.raw ?? {}) as { text?: unknown; time?: unknown; section?: unknown };
  const { date, endDate } = eventDatesFromPeriod(a.applyPeriodText);
  const r = await saveNewsletterEvent(me, {
    title: a.title,
    text: typeof raw.text === "string" ? raw.text : (a.summary ?? a.title),
    organization: a.organization,
    date,
    endDate,
    time: typeof raw.time === "string" ? raw.time : null,
    href: a.url,
  });
  return r.id ? { ok: true, id: r.id } : { ok: false, message: "행사를 만들지 못했어요" };
}

/** 이 공고를 이미 행사로 옮겼으면 그 행사 id (같은 제목·행사일) */
export async function movedEventId(companyId: string, a: { title: string; applyPeriodText: string | null }): Promise<string | null> {
  const { date } = eventDatesFromPeriod(a.applyPeriodText);
  const found = await prisma.event.findUnique({
    where: { companyId_dedupeKey: { companyId, dedupeKey: eventDedupeKey(a.title.slice(0, 300), date) } },
    select: { id: true },
  });
  return found?.id ?? null;
}
