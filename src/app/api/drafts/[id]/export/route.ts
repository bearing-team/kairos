import { requireUser } from "@/server/session";
import { loadExportDoc } from "@/server/export/load";
import { exportFileName, toDocx, toMarkdown } from "@/server/export/format";
import { draftToHwp } from "@/server/export/hwp";

const disposition = (name: string) => `attachment; filename*=UTF-8''${encodeURIComponent(name)}`;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  const { id } = await params;
  const doc = await loadExportDoc(id, me.companyId);
  if (!doc) return new Response("Not found", { status: 404 });
  const format = new URL(req.url).searchParams.get("format");
  if (format === "hwp") {
    const out = await draftToHwp(id);
    if (!out) return new Response("양식 채우기 초안이 아니거나 원본 양식이 없어요", { status: 404 });
    return new Response(new Uint8Array(out.buf), { headers: { "content-type": "application/x-hwp", "content-disposition": disposition(out.fileName) } });
  }
  if (format === "md") {
    return new Response(toMarkdown(doc), { headers: { "content-type": "text/markdown; charset=utf-8", "content-disposition": disposition(exportFileName(doc, "md")) } });
  }
  if (format === "docx") {
    const buf = await toDocx(doc);
    return new Response(new Uint8Array(buf), {
      headers: { "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "content-disposition": disposition(exportFileName(doc, "docx")) },
    });
  }
  return new Response("format은 hwp, docx 또는 md", { status: 400 });
}
