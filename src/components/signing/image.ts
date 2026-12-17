// 서명·도장 이미지를 브라우저에서 투명 PNG로 만든다 (서버는 이미지를 고치지 않는다).

/** 가장 긴 변 (px). 문서 위에 작게 찍히므로 이 정도면 인쇄에도 충분하다 */
export const MARK_OUT_SIDE = 900;

/** 밝은 바탕을 투명하게. 밝을수록 더 투명하게 해서 가장자리가 부드럽다 */
export function clearLightBackground(data: ImageData, threshold = 215) {
  const d = data.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (lum >= 245) d[i + 3] = 0;
    else if (lum > threshold) d[i + 3] = Math.round(d[i + 3] * ((245 - lum) / (245 - threshold)));
  }
}

/** 보이는 픽셀만 남기고 잘라 낸다. 다 투명하면 null */
export function trimCanvas(src: HTMLCanvasElement, pad = 6): HTMLCanvasElement | null {
  const ctx = src.getContext("2d");
  if (!ctx) return null;
  const { width, height } = src;
  const d = ctx.getImageData(0, 0, width, height).data;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (d[(y * width + x) * 4 + 3] > 12) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad);
  maxY = Math.min(height - 1, maxY + pad);
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const scale = Math.min(1, MARK_OUT_SIDE / Math.max(w, h));
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(w * scale));
  out.height = Math.max(1, Math.round(h * scale));
  out.getContext("2d")?.drawImage(src, minX, minY, w, h, 0, 0, out.width, out.height);
  return out;
}

export function toPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
}

/** 올린 이미지 파일 → (바탕 지우기) → 잘라 낸 캔버스 */
export async function imageFileToMark(file: File, clearBackground: boolean): Promise<HTMLCanvasElement | null> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bitmap.width * scale));
  c.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close();
  if (clearBackground) {
    const data = ctx.getImageData(0, 0, c.width, c.height);
    clearLightBackground(data);
    ctx.putImageData(data, 0, 0);
  }
  return trimCanvas(c);
}
