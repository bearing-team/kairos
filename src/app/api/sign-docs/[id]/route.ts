import { createHash } from "node:crypto";
import { putSubmission, readLocalSubmission, submissionDownloadUrl, submissionsOnS3 } from "@/server/drafting/storage";
import { requireUser } from "@/server/session";
import { docFile, pendingDocUpload } from "@/server/signing/docs";

type Ctx = { params: Promise<{ id: string }> };
const PRIVATE = { "cache-control": "private, no-store" };

/**
 * 원본(?file=original, 기본) 또는 날인한 PDF(?file=signed) 받기. 같은 회사만.
 * ?download=1이면 내려받기, 아니면 화면에서 읽을 수 있게 inline.
 * S3면 잠깐만 쓸 수 있는 주소로 보낸다 (Amplify 응답 크기 제한). 화면이 fetch로 읽으므로 버킷 CORS에 GET이 필요하다
 */
export async function GET(req: Request, { params }: Ctx) {
  const me = await requireUser();
  const { id } = await params;
  const q = new URL(req.url).searchParams;
  const f = await docFile(me, id, q.get("file") === "signed" ? "signed" : "original");
  if (!f) return new Response("Not found", { status: 404, headers: PRIVATE });
  const disposition = `${q.get("download") === "1" ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(f.fileName)}`;
  if (submissionsOnS3()) return new Response(null, { status: 302, headers: { ...PRIVATE, location: await submissionDownloadUrl(f.fileKey, disposition, "application/pdf") } });
  const buf = await readLocalSubmission(f.fileKey).catch(() => null);
  if (!buf) return new Response("Not found", { status: 404, headers: PRIVATE });
  return new Response(new Uint8Array(buf), { headers: { ...PRIVATE, "content-type": "application/pdf", "content-disposition": disposition, "x-content-type-options": "nosniff" } });
}

/** 로컬 저장소일 때만: startDocUpload()로 만든 문서의 내용 받기 */
export async function PUT(req: Request, { params }: Ctx) {
  const me = await requireUser();
  if (submissionsOnS3()) return new Response("Not found", { status: 404 });
  const { id } = await params;
  const f = await pendingDocUpload(me, id);
  if (!f || !req.body) return new Response("Not found", { status: 404 });
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = req.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > f.size) {
      await reader.cancel();
      return new Response("Size mismatch", { status: 400 });
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(Buffer.concat(chunks));
  if (buf.length !== f.size || createHash("sha256").update(buf).digest("hex") !== f.sha256) return new Response("Content mismatch", { status: 400 });
  await putSubmission(f.fileKey, buf, f.sha256);
  return new Response(null, { status: 204 });
}
