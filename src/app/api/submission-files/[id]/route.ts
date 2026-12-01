import { createHash } from "node:crypto";
import { viewType } from "@/lib/submissionFiles";
import { putSubmission, readLocalSubmission, submissionDownloadUrl, submissionsOnS3 } from "@/server/drafting/storage";
import { requireUser } from "@/server/session";
import { pendingUpload, storedFile } from "@/server/tracking/files";

type Ctx = { params: Promise<{ id: string }> };
const PRIVATE = { "cache-control": "private, no-store" };

/** 파일 받기 (같은 회사만). ?view=1이면 이미지·PDF는 브라우저에서 바로 연다. S3면 잠깐만 쓸 수 있는 주소로 보낸다 (Amplify 응답 크기 제한을 피함) */
export async function GET(req: Request, { params }: Ctx) {
  const me = await requireUser();
  const { id } = await params;
  const f = await storedFile(me, id);
  if (!f) return new Response("Not found", { status: 404, headers: PRIVATE });
  const view = new URL(req.url).searchParams.get("view") === "1" ? viewType(f.fileName) : null;
  const contentType = view ?? "application/octet-stream";
  const disposition = `${view ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(f.fileName)}`;
  if (submissionsOnS3()) return new Response(null, { status: 302, headers: { ...PRIVATE, location: await submissionDownloadUrl(f.fileKey, disposition, contentType) } });
  const buf = await readLocalSubmission(f.fileKey).catch(() => null);
  if (!buf) return new Response("Not found", { status: 404, headers: PRIVATE });
  return new Response(new Uint8Array(buf), {
    headers: { ...PRIVATE, "content-type": contentType, "content-disposition": disposition, "x-content-type-options": "nosniff" },
  });
}

/** 로컬 저장소일 때만: startUpload()로 만든 파일의 내용 받기 */
export async function PUT(req: Request, { params }: Ctx) {
  const me = await requireUser();
  if (submissionsOnS3()) return new Response("Not found", { status: 404 });
  const { id } = await params;
  const f = await pendingUpload(me, id);
  if (!f || !req.body) return new Response("Not found", { status: 404 });

  // 올리겠다고 한 크기를 넘으면 바로 멈춘다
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
