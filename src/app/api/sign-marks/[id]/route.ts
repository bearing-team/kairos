import { readStoredFile } from "@/server/drafting/storage";
import { requireUser } from "@/server/session";
import { markFile } from "@/server/signing/marks";

type Ctx = { params: Promise<{ id: string }> };
const PRIVATE = { "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" };

/** 서명·도장 이미지 보기 (같은 회사만). 작은 PNG라 서버가 바로 보낸다. 내용이 바뀌면 id가 바뀌므로 한 시간 캐시 */
export async function GET(_req: Request, { params }: Ctx) {
  const me = await requireUser();
  const { id } = await params;
  const m = await markFile(me, id);
  if (!m) return new Response("Not found", { status: 404, headers: { "cache-control": "private, no-store" } });
  const buf = await readStoredFile(m.fileKey).catch(() => null);
  if (!buf) return new Response("Not found", { status: 404, headers: { "cache-control": "private, no-store" } });
  return new Response(new Uint8Array(buf), { headers: { ...PRIVATE, "content-type": "image/png", etag: `"${m.sha256}"` } });
}
