import { degrees, PDFDocument, type PDFImage } from "pdf-lib";
import { toPdfPlacement, type Rect } from "@/lib/signing";

// 원본 PDF 위에 서명·도장 PNG를 그린 새 PDF를 만든다 (server-only 없이: 테스트에서도 쓴다).
// 좌표는 화면에 보이는 페이지 기준 비율 → toPdfPlacement()가 크롭 상자·회전을 반영해 PDF 좌표로 바꾼다.

export class PdfProblem extends Error {}

/** 올린 PDF를 열 수 있는지 보고 쪽수를 센다. 암호가 걸린 PDF는 날인할 수 없다 */
export async function inspectPdf(buf: Uint8Array): Promise<{ pageCount: number }> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(buf, { updateMetadata: false });
  } catch (e) {
    if (e instanceof Error && /encrypt/i.test(e.message)) throw new PdfProblem("암호가 걸린 PDF는 날인할 수 없어요. 암호를 풀고 다시 저장해 올려 주세요");
    throw new PdfProblem("PDF를 열지 못했어요. 파일이 깨졌는지 확인해 주세요");
  }
  const pageCount = doc.getPageCount();
  if (pageCount < 1) throw new PdfProblem("페이지가 없는 PDF예요");
  return { pageCount };
}

export type StampItem = Rect & { markId: string };

export async function stampPdf(original: Uint8Array, items: StampItem[], images: Map<string, Uint8Array>): Promise<Uint8Array> {
  const doc = await PDFDocument.load(original, { updateMetadata: false });
  const pages = doc.getPages();
  const embedded = new Map<string, PDFImage>();
  for (const it of items) {
    const page = pages[it.page - 1];
    if (!page) throw new PdfProblem("없는 페이지에 놓인 것이 있어요");
    let img = embedded.get(it.markId);
    if (!img) {
      const png = images.get(it.markId);
      if (!png) throw new PdfProblem("서명·도장 이미지를 찾지 못했어요");
      img = await doc.embedPng(png);
      embedded.set(it.markId, img);
    }
    const p = toPdfPlacement(it, page.getCropBox(), page.getRotation().angle);
    page.drawImage(img, { x: p.x, y: p.y, width: p.width, height: p.height, rotate: degrees(p.rotate) });
  }
  return doc.save({ useObjectStreams: false });
}
