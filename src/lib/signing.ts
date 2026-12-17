// 전자서명·전자 직인: 화면과 서버가 같이 쓰는 규칙 (순수 함수).
// 좌표는 화면에 보이는(회전을 적용한) 페이지 대비 비율 0~1, 왼쪽 위 기준으로 저장한다.
// PDF에 찍을 때만 toPdfPlacement()로 PDF 좌표(왼쪽 아래 기준, pt)로 바꾼다.

export const MARK_KINDS = ["signature", "stamp", "corp_seal"] as const;
export type MarkKind = (typeof MARK_KINDS)[number];

export const MARK_LABEL: Record<MarkKind, string> = { signature: "서명", stamp: "도장", corp_seal: "법인 도장" };
/** 문서 화면에서 부르는 이름 (내 것 / 법인) */
export const isPersonal = (kind: MarkKind) => kind !== "corp_seal";

/** 서명·도장 이미지: 브라우저가 투명 PNG로 만들어 올린다 */
export const MARK_MAX_BYTES = 1024 * 1024;
export const MARK_MAX_SIDE = 2000;
/** 날인할 문서: PDF만 */
export const DOC_MAX_BYTES = 30 * 1024 * 1024;
export const DOC_MAX_PAGES = 300;
export const MAX_PLACEMENTS = 60;

export function checkDocFile(name: string, size: number): string | null {
  if (!/\.pdf$/i.test(name.trim())) {
    if (/\.(hwp|hwpx|docx?|xlsx?)$/i.test(name.trim())) return "PDF만 올릴 수 있어요. 한글·워드에서 PDF로 저장해서 올려 주세요";
    return "PDF만 올릴 수 있어요";
  }
  if (size <= 0) return "빈 파일이에요";
  if (size > DOC_MAX_BYTES) return `한 파일 ${DOC_MAX_BYTES / 1024 / 1024}MB까지 올릴 수 있어요`;
  return null;
}

/** PNG 머리(시그니처 + IHDR)에서 크기를 읽는다. PNG가 아니면 null */
export function pngSize(buf: Uint8Array): { width: number; height: number } | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (buf.length < 33 || sig.some((b, i) => buf[i] !== b)) return null;
  if (String.fromCharCode(buf[12], buf[13], buf[14], buf[15]) !== "IHDR") return null;
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const width = dv.getUint32(16);
  const height = dv.getUint32(20);
  return width > 0 && height > 0 ? { width, height } : null;
}

export type MarkRef = { id: string; kind: MarkKind; ownerId: string | null; retiredAt: Date | string | null };

/** 이 표지를 내가 새로 놓거나 옮길 수 있는지: 내 개인 서명·도장, 또는 법인 도장. 바꾼(이전) 것은 아무도 못 쓴다 */
export function canUseMark(mark: MarkRef, userId: string): boolean {
  if (mark.retiredAt) return false;
  return mark.kind === "corp_seal" ? mark.ownerId === null : mark.ownerId === userId;
}

// ── 놓은 것 ─────────────────────────────

export type Rect = { page: number; x: number; y: number; w: number; h: number };
export type PlacementInput = Rect & { id?: string | null; markId: string };
export type PlacementRow = Rect & { id: string; markId: string; placedById: string | null };

const EPS = 1e-6;
const MIN_SIDE = 0.005;

/** 페이지 안에 있고 너무 작지 않은지 */
export function rectProblem(r: Rect, pageCount: number): string | null {
  const nums = [r.x, r.y, r.w, r.h];
  if (!Number.isInteger(r.page) || r.page < 1 || r.page > pageCount) return "없는 페이지예요";
  if (nums.some((n) => !Number.isFinite(n))) return "위치를 읽지 못했어요";
  if (r.w < MIN_SIDE || r.h < MIN_SIDE) return "너무 작아요";
  if (r.x < -EPS || r.y < -EPS || r.x + r.w > 1 + EPS || r.y + r.h > 1 + EPS) return "페이지 밖으로 나갔어요";
  return null;
}

const sameRect = (a: Rect, b: Rect) => a.page === b.page && [a.x - b.x, a.y - b.y, a.w - b.w, a.h - b.h].every((d) => Math.abs(d) < 1e-4);

export type PlanResult =
  | { ok: true; keep: string[]; update: (Rect & { id: string })[]; create: (Rect & { markId: string })[]; remove: string[] }
  | { ok: false; message: string };

/**
 * 화면에서 보낸 놓은 것 목록을 저장할 일로 바꾼다.
 * - 내가 쓸 수 있는 표지(canUse)는 새로 놓고, 옮기고, 뺄 수 있다
 * - 다른 사람의 개인 서명·도장, 이전 것은 그대로만 둘 수 있다(빠져 있으면 남긴다)
 */
export function planPlacements(existing: PlacementRow[], incoming: PlacementInput[], marks: Map<string, MarkRef>, userId: string, pageCount: number): PlanResult {
  if (incoming.length > MAX_PLACEMENTS) return { ok: false, message: `한 문서에 ${MAX_PLACEMENTS}개까지 놓을 수 있어요` };
  const byId = new Map(existing.map((p) => [p.id, p]));
  const usable = (markId: string) => {
    const m = marks.get(markId);
    return !!m && canUseMark(m, userId);
  };
  const keep: string[] = [];
  const update: (Rect & { id: string })[] = [];
  const create: (Rect & { markId: string })[] = [];
  const seen = new Set<string>();

  for (const p of incoming) {
    const old = p.id ? byId.get(p.id) : undefined;
    if (p.id && !old) return { ok: false, message: "그 사이 문서가 바뀌었어요. 새로고침한 뒤 다시 해 주세요" };
    if (old) {
      if (seen.has(old.id)) return { ok: false, message: "같은 표지가 두 번 들어 있어요" };
      seen.add(old.id);
      if (old.markId !== p.markId) return { ok: false, message: "그 사이 문서가 바뀌었어요. 새로고침한 뒤 다시 해 주세요" };
      if (sameRect(old, p)) {
        keep.push(old.id);
        continue;
      }
      if (!usable(old.markId)) return { ok: false, message: "다른 사람의 서명·도장은 옮길 수 없어요" };
      const bad = rectProblem(p, pageCount);
      if (bad) return { ok: false, message: bad };
      update.push({ id: old.id, page: p.page, x: p.x, y: p.y, w: p.w, h: p.h });
      continue;
    }
    if (!marks.has(p.markId)) return { ok: false, message: "서명·도장을 찾지 못했어요. 새로고침해 주세요" };
    if (!usable(p.markId)) return { ok: false, message: "내 서명·도장과 법인 도장만 놓을 수 있어요" };
    const bad = rectProblem(p, pageCount);
    if (bad) return { ok: false, message: bad };
    create.push({ markId: p.markId, page: p.page, x: p.x, y: p.y, w: p.w, h: p.h });
  }

  const remove: string[] = [];
  for (const old of existing) {
    if (seen.has(old.id)) continue;
    if (usable(old.markId)) remove.push(old.id);
    else keep.push(old.id); // 남의 것은 화면에서 빠져 와도 그대로 둔다
  }
  return { ok: true, keep, update, create, remove };
}

/** 날인할 수 없는 이유 (없으면 null) */
export function signProblem(placements: { markId: string }[], marks: Map<string, MarkRef>): string | null {
  if (!placements.length) return "서명이나 도장을 하나 이상 놓아 주세요";
  if (placements.some((p) => marks.get(p.markId)?.retiredAt)) return "바뀌기 전 서명·도장이 놓여 있어요. 빼고 새것으로 다시 놓아 주세요";
  return null;
}

/** 표지마다 몇 개를 몇 쪽에 찍었는지 (사용 기록) */
export function summarizeUses(placements: { markId: string; page: number }[]): { markId: string; pages: number[]; count: number }[] {
  const by = new Map<string, { pages: Set<number>; count: number }>();
  for (const p of placements) {
    const u = by.get(p.markId) ?? { pages: new Set<number>(), count: 0 };
    u.pages.add(p.page);
    u.count += 1;
    by.set(p.markId, u);
  }
  return [...by].map(([markId, u]) => ({ markId, pages: [...u.pages].sort((a, b) => a - b), count: u.count }));
}

export function usesText(pages: number[], count: number): string {
  const where = pages.length === 1 ? `${pages[0]}쪽` : `${pages.join("·")}쪽`;
  return `${where}에 ${count}개`;
}

// ── PDF 좌표 ─────────────────────────────

export type PageBox = { x: number; y: number; width: number; height: number };

export const normalizeRotation = (deg: number) => ((Math.round(deg / 90) * 90) % 360 + 360) % 360;

/** 화면에 보이는 페이지 크기(pt): 90·270도면 가로세로가 바뀐다 */
export function displaySize(box: PageBox, rotation: number): { width: number; height: number } {
  const r = normalizeRotation(rotation);
  return r === 90 || r === 270 ? { width: box.height, height: box.width } : { width: box.width, height: box.height };
}

/** 화면 좌표(pt, 왼쪽 위 기준) → PDF 사용자 좌표 */
export function displayToUser(u: number, v: number, box: PageBox, rotation: number): { x: number; y: number } {
  const { width: W, height: H } = box;
  const r = normalizeRotation(rotation);
  const [a, b] = r === 0 ? [u, H - v] : r === 90 ? [v, u] : r === 180 ? [W - u, v] : [W - v, H - u];
  return { x: box.x + a, y: box.y + b };
}

/**
 * 놓은 것(비율) → pdf-lib drawImage 인자.
 * 이미지의 왼쪽 아래(화면 기준) 모서리를 기준점으로, 페이지 회전만큼 반시계로 돌려 그리면 화면에서 똑바로 보인다
 */
export function toPdfPlacement(rect: Omit<Rect, "page">, box: PageBox, rotation: number): { x: number; y: number; width: number; height: number; rotate: number } {
  const d = displaySize(box, rotation);
  const u = rect.x * d.width;
  const v = rect.y * d.height;
  const width = rect.w * d.width;
  const height = rect.h * d.height;
  const anchor = displayToUser(u, v + height, box, rotation);
  return { x: anchor.x, y: anchor.y, width, height, rotate: normalizeRotation(rotation) };
}
