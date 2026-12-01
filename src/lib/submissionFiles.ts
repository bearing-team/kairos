// 제출 파일: 올릴 수 있는 형식·크기, 이전 파일 묶기 (화면·서버 공통, 순수)

export const SUBMISSION_EXTS = ["pdf", "hwp", "hwpx", "doc", "docx", "ppt", "pptx", "xls", "xlsx", "zip", "jpg", "jpeg", "png", "webp"] as const;
export const MAX_SUBMISSION_BYTES = 50 * 1024 * 1024;
export const ACCEPT = SUBMISSION_EXTS.map((e) => `.${e}`).join(",");
export const FILE_HELP = "PDF, HWP, 워드, 파워포인트, 엑셀, ZIP, 이미지 · 파일마다 50MB까지";

export const fileExt = (name: string) => (/\.([^.]+)$/.exec(name.trim())?.[1] ?? "").toLowerCase();

/** 브라우저에서 바로 열어도 되는 형식. 스크립트가 들어갈 수 있는 HTML·SVG는 넣지 않는다 */
const VIEW_TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf" };
export const viewType = (name: string): string | null => VIEW_TYPES[fileExt(name)] ?? null;
export const isImage = (name: string) => viewType(name)?.startsWith("image/") ?? false;

/** 올릴 수 없으면 이유 */
export function checkSubmissionFile(name: string, size: number): string | null {
  if (!(SUBMISSION_EXTS as readonly string[]).includes(fileExt(name))) return "올릴 수 없는 형식이에요";
  if (size <= 0) return "빈 파일이에요";
  if (size > MAX_SUBMISSION_BYTES) return "파일이 50MB보다 커요";
  return null;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

type Versioned = { id: string; replacesId: string | null; removedAt: Date | null };

/** 이 파일이 바꾼 이전 파일들, 가까운 것부터 (뺀 파일 포함) */
export function ancestors<T extends Versioned>(files: T[], id: string): T[] {
  const byId = new Map(files.map((f) => [f.id, f]));
  const out: T[] = [];
  for (let f = byId.get(id); f?.replacesId; ) {
    f = byId.get(f.replacesId);
    if (!f || out.includes(f)) break;
    out.push(f);
  }
  return out;
}

/** 지금 파일마다 이전 파일을 묶는다. 뺀 파일은 따로 (중간 파일을 빼도 그 앞 파일은 이어진다) */
export function groupFiles<T extends Versioned>(files: T[]): { current: { file: T; previous: T[] }[]; removed: T[] } {
  const live = files.filter((f) => !f.removedAt);
  const replaced = new Set(live.flatMap((f) => ancestors(files, f.id).map((a) => a.id)));
  return {
    current: live.filter((f) => !replaced.has(f.id)).map((file) => ({ file, previous: ancestors(files, file.id).filter((a) => !a.removedAt) })),
    removed: files.filter((f) => f.removedAt),
  };
}

/** 뺀 파일을 다시 넣으면 같은 이전 파일에서 갈라진 "지금 파일"이 둘이 되는지 */
export function restoreConflicts(files: Versioned[], id: string): boolean {
  const mine = new Set(ancestors(files, id).map((a) => a.id));
  return files.some((f) => {
    if (f.removedAt || f.id === id || mine.has(f.id)) return false;
    const chain = ancestors(files, f.id).map((a) => a.id);
    return !chain.includes(id) && chain.some((a) => mine.has(a));
  });
}
