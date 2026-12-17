import { deflateSync } from "node:zlib";
import { decodePDFRawStream, degrees, PDFArray, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { inspectPdf, PdfProblem, stampPdf } from "./stamp";

/** 2×1 빨간 투명 PNG */
function tinyPng(): Uint8Array {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(2, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.from([0, 208, 49, 45, 255, 208, 49, 45, 128]);
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}

async function sample(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([600, 800]);
  const p2 = doc.addPage([600, 800]);
  p2.setRotation(degrees(90));
  return doc.save();
}

/** 페이지의 모든 내용 스트림을 풀어서 글자로 */
function contents(doc: PDFDocument, index: number): string {
  const node = doc.getPages()[index].node;
  const c = node.Contents();
  const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
  return streams
    .filter((s): s is PDFRawStream => s instanceof PDFRawStream)
    .map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1"))
    .join("\n");
}

describe("inspectPdf", () => {
  it("쪽수를 센다", async () => {
    expect(await inspectPdf(await sample())).toEqual({ pageCount: 2 });
  });
  it("PDF가 아니면 거절", async () => {
    await expect(inspectPdf(new TextEncoder().encode("hello"))).rejects.toBeInstanceOf(PdfProblem);
  });
});

describe("stampPdf", () => {
  it("놓은 자리에 이미지를 그린다 (회전 페이지 포함)", async () => {
    const out = await stampPdf(
      await sample(),
      [
        { markId: "seal", page: 1, x: 0.5, y: 0.25, w: 0.1, h: 0.05 },
        { markId: "seal", page: 2, x: 0.5, y: 0.5, w: 0.1, h: 0.1 },
      ],
      new Map([["seal", tinyPng()]]),
    );
    const doc = await PDFDocument.load(out);
    expect(doc.getPageCount()).toBe(2);
    // 1쪽: 왼쪽 아래 (300, 560), 크기 60x40
    expect(contents(doc, 0)).toMatch(/1 0 0 1 300 560 cm[\s\S]*60 0 0 40 0 0 cm[\s\S]*Do/);
    // 2쪽(90도): 화면 800x600 → 기준점 (360, 400), 90도 회전, 크기 80x60
    expect(contents(doc, 1)).toMatch(/1 0 0 1 360 400 cm\n0\.0*\d* 1 -1 0\.0*\d* 0 0 cm\n80 0 0 60 0 0 cm[\s\S]*Do/);
    const xobjects = doc.getPages()[0].node.Resources()?.lookup(PDFName.of("XObject"));
    expect(xobjects).toBeTruthy();
  });

  it("없는 페이지는 거절", async () => {
    await expect(stampPdf(await sample(), [{ markId: "seal", page: 3, x: 0, y: 0, w: 0.1, h: 0.1 }], new Map([["seal", tinyPng()]]))).rejects.toBeInstanceOf(PdfProblem);
  });
});
