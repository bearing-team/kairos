// 행사 캘린더 파일(.ics) 받기. 같은 회사 행사만, 서버에서 만들어 바로 내려준다 (외부로 보내지 않음)
import { requireUser } from "@/server/session";
import { getEvent } from "@/server/events/store";
import { eventIcs } from "@/lib/ics";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  const { id } = await params;
  const e = await getEvent(me, id);
  if (!e) return new Response("Not found", { status: 404 });
  const base = process.env.APP_BASE_URL?.trim().replace(/\/+$/, "") || new URL(req.url).origin;
  const ics = eventIcs(e, `${base}/events/${e.id}`, new Date());
  if (!ics) return new Response("행사 날짜가 없어서 캘린더 파일을 만들 수 없어요", { status: 404 });
  const name = `${e.title.replace(/[\\/:*?"<>|\r\n]+/g, " ").trim().slice(0, 80) || "행사"}.ics`;
  return new Response(ics, {
    headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, "cache-control": "private, no-store" },
  });
}
