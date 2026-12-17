"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";

// 브라우저에서 PDF를 그린다 (pdfjs-dist). 서버에서는 불러오지 않는다.

let lib: Promise<typeof import("pdfjs-dist")> | null = null;
function pdfjs() {
  lib ??= import("pdfjs-dist").then((m) => {
    m.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    return m;
  });
  return lib;
}

export type PageSize = { width: number; height: number }; // 회전을 적용한 화면 크기 (pt)

export function usePdf(url: string) {
  const [state, setState] = useState<{ doc: PDFDocumentProxy; sizes: PageSize[] } | { error: string } | null>(null);
  useEffect(() => {
    let alive = true;
    let loaded: PDFDocumentProxy | null = null;
    (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(String(res.status));
        const data = new Uint8Array(await res.arrayBuffer());
        const m = await pdfjs();
        const doc = await m.getDocument({ data, isEvalSupported: false }).promise;
        loaded = doc;
        const sizes: PageSize[] = [];
        for (let i = 1; i <= doc.numPages; i++) {
          const vp = (await doc.getPage(i)).getViewport({ scale: 1 });
          sizes.push({ width: vp.width, height: vp.height });
        }
        if (alive) setState({ doc, sizes });
      } catch (e) {
        console.error("[sign] PDF 열기 실패", e);
        if (alive) setState({ error: "PDF를 열지 못했어요. 새로고침해 주세요" });
      }
    })();
    return () => {
      alive = false;
      void loaded?.destroy();
    };
  }, [url]);
  return state;
}

/** 한 페이지를 cssWidth 너비로 캔버스에 그린다 */
export function PdfCanvas({ doc, page, cssWidth, size, className }: { doc: PDFDocumentProxy; page: number; cssWidth: number; size: PageSize; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let task: RenderTask | null = null;
    let alive = true;
    (async () => {
      const p = await doc.getPage(page);
      const c = ref.current;
      if (!alive || !c || cssWidth <= 0) return;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const vp = p.getViewport({ scale: (cssWidth / size.width) * ratio });
      c.width = Math.round(vp.width);
      c.height = Math.round(vp.height);
      const ctx = c.getContext("2d");
      if (!ctx) return;
      task = p.render({ canvasContext: ctx, viewport: vp });
      await task.promise.catch(() => undefined);
    })();
    return () => {
      alive = false;
      task?.cancel();
    };
  }, [doc, page, cssWidth, size.width]);
  return <canvas ref={ref} aria-hidden="true" className={className} style={{ width: cssWidth, height: (cssWidth * size.height) / size.width }} />;
}
