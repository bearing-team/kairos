"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { Prisma } from "@/generated/prisma/client";
import { cleanEventUrl } from "@/server/events/eventPage";
import { loadEventList } from "@/server/events/eventList";
import { BIZINFO_EVENT_URL } from "@/server/events/bizinfoEvents";
import { BIZINFO_NO_KEY, claimEventSource } from "@/server/events/sources";
import { SUGGESTED_EVENT_SOURCES, type SuggestedEventSource } from "@/lib/eventSources";
import { secret } from "@/server/secrets";
import { runInBackground } from "@/server/jobs/background";
import { llmConfigured } from "@/server/llm";
import { requireUser } from "@/server/session";

export type EventSourceState = { ok: boolean; message: string; errors?: Record<string, string> } | null;

const PATH = "/events/sources";
const NO_KEY = "ANTHROPIC_API_KEY가 없어 행사를 고를 수 없어요";
const NOT_FOUND = { ok: false, message: "행사 소스를 찾지 못했어요" };
const invalid = (url: string): EventSourceState => ({ ok: false, message: "입력값을 확인해 주세요", errors: { url } });

/** 목록을 열 수 있는지(robots.txt·링크) 보고 등록한 뒤, 첫 확인은 응답 뒤에 */
export async function addEventSource(_prev: EventSourceState, fd: FormData): Promise<EventSourceState> {
  const me = await requireUser();
  let url: string;
  try {
    url = cleanEventUrl(String(fd.get("url") ?? ""));
  } catch {
    return invalid("올바른 주소를 넣어 주세요 (https://로 시작)");
  }
  return addPageSource(me.companyId, url, String(fd.get("name") ?? ""));
}

async function addPageSource(companyId: string, url: string, givenName: string): Promise<EventSourceState> {
  const me = { companyId };
  const dup = await prisma.eventSource.findUnique({ where: { companyId_url: { companyId: me.companyId, url } }, select: { name: true } });
  if (dup) return invalid(`이미 등록한 페이지예요: ${dup.name}`);

  let title: string | null;
  try {
    const page = await loadEventList(url);
    if (!page.items.length) return invalid("목록에서 링크를 찾지 못했어요. 스크립트로 불러오는 사이트는 매일 확인할 수 없어요");
    title = page.title;
  } catch (e) {
    return invalid(e instanceof Error ? e.message : "페이지를 열지 못했어요");
  }

  const name = (givenName.trim() || title || new URL(url).hostname).slice(0, 80);
  const ready = llmConfigured();
  let id: string;
  try {
    ({ id } = await prisma.eventSource.create({ data: { companyId: me.companyId, url, name, checkingAt: ready ? new Date() : null }, select: { id: true } }));
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return invalid("이미 등록한 페이지예요");
    throw e;
  }
  if (ready) await runInBackground({ kind: "event-source-check", sourceId: id });
  revalidatePath(PATH);
  return { ok: true, message: ready ? "등록했어요. 지금 행사를 찾는 중이에요" : "등록했어요. ANTHROPIC_API_KEY를 넣으면 행사를 찾기 시작해요" };
}

export async function checkEventSourceNow(id: string): Promise<EventSourceState> {
  const me = await requireUser();
  const mine = await prisma.eventSource.findFirst({ where: { id, companyId: me.companyId }, select: { id: true, kind: true } });
  if (!mine) return NOT_FOUND;
  // 기업마당 API는 LLM 없이 규칙으로만 거른다 → 기업마당 키만 있으면 된다
  if (mine.kind === "bizinfo_api" ? !secret("BIZINFO_API_KEY") : !llmConfigured()) return { ok: false, message: mine.kind === "bizinfo_api" ? BIZINFO_NO_KEY : NO_KEY };
  if (!(await claimEventSource(mine.id))) return { ok: false, message: "이미 확인하는 중이에요" };
  await runInBackground({ kind: "event-source-check", sourceId: mine.id });
  revalidatePath(PATH);
  return { ok: true, message: "확인을 시작했어요" };
}

export async function setEventSourceEnabled(id: string, enabled: boolean): Promise<EventSourceState> {
  const me = await requireUser();
  const n = await prisma.eventSource.updateMany({ where: { id, companyId: me.companyId }, data: { enabled: enabled === true } });
  if (!n.count) return NOT_FOUND;
  revalidatePath(PATH);
  return { ok: true, message: enabled ? "매일 확인을 다시 켰어요" : "매일 확인을 껐어요" };
}

/** 소스만 지운다. 이미 가져온 행사는 남긴다 (참석자·상태가 있을 수 있음) */
export async function deleteEventSource(id: string): Promise<EventSourceState> {
  const me = await requireUser();
  const n = await prisma.eventSource.deleteMany({ where: { id, companyId: me.companyId } });
  if (!n.count) return NOT_FOUND;
  revalidatePath(PATH);
  return { ok: true, message: "소스를 삭제했어요. 가져온 행사는 그대로 있어요" };
}

/** 추천 소스 한 번에 연결 (행사 소스 화면의 "추천 소스"). 페이지 소스는 직접 넣을 때와 같은 검사를 거친다 */
export async function connectSuggestedSource(key: SuggestedEventSource["key"]): Promise<EventSourceState> {
  const me = await requireUser();
  const s = SUGGESTED_EVENT_SOURCES.find((x) => x.key === key);
  if (!s) return { ok: false, message: "추천 소스를 찾지 못했어요" };
  if (s.kind === "page") return addPageSource(me.companyId, s.url, s.name);

  const ready = !!secret("BIZINFO_API_KEY");
  let id: string;
  try {
    ({ id } = await prisma.eventSource.create({
      data: { companyId: me.companyId, kind: "bizinfo_api", url: BIZINFO_EVENT_URL, name: s.name, checkingAt: ready ? new Date() : null },
      select: { id: true },
    }));
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { ok: false, message: "이미 연결했어요" };
    throw e;
  }
  if (ready) await runInBackground({ kind: "event-source-check", sourceId: id });
  revalidatePath(PATH);
  return { ok: true, message: ready ? "연결했어요. 지금 행사를 가져오는 중이에요" : "연결했어요. 회사 프로필 → 연결 키에 기업마당 키를 넣으면 가져오기 시작해요" };
}
