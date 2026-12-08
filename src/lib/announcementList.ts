// 공고 목록의 순수 규칙: 소식(뉴스·투자) 구분, 소싱 상태 판단, 목록 주소, 분류 단축키. 서버·클라이언트 공용
import type { Prisma } from "@/generated/prisma/client";

/** 뉴스레터에서 지원할 공고가 아닌 줄(뉴스·투자·기타). 점수를 매기지 않고, 기본 목록·분류 대기열에서 빠진다 */
// 행사는 행사 메뉴로 옮긴다 (M6 3단계). 예전에 공고로 들어온 행사 줄도 공고 목록·점수에서 뺀다
export const NEWSLETTER_UNSCORED = ["뉴스", "투자", "행사", "기타"];

export function isNewsItem(a: { source: string; category: string | null }): boolean {
  return a.source === "newsletter" && a.category !== null && NEWSLETTER_UNSCORED.includes(a.category);
}

/** 소식만 */
export const NEWS_WHERE: Prisma.AnnouncementWhereInput = { source: "newsletter", category: { in: NEWSLETTER_UNSCORED } };
/** 소식이 아닌 것 (category가 null인 줄도 남게 OR로 푼다. NOT은 SQL에서 null을 같이 빼 버린다) */
export const NOT_NEWS_WHERE: Prisma.AnnouncementWhereInput = {
  OR: [{ source: { not: "newsletter" } }, { category: null }, { category: { notIn: NEWSLETTER_UNSCORED } }],
};

// ── 소싱 상태 ─────────────────────────────

/** 마지막으로 새 공고를 확인한 지 이만큼 지나면 "오래 못 가져왔어요" (매일 아침 실행 + 여유) */
export const STALE_HOURS = 36;

export type SourceProbe = {
  label: string;
  /** 키가 있거나 켜 둔 게시판 */
  active: boolean;
  /** 마지막으로 끝난 실행 */
  lastAt: Date | null;
  lastError: string | null;
};

export type SourceHealth = {
  /** 마지막 실행이 실패한 소스 */
  failing: { label: string; error: string }[];
  /** 켜 둔 소스 중 마지막 성공 */
  lastSuccessAt: Date | null;
  /** 켜 둔 소스가 있는데 오래 성공하지 못함 */
  stale: boolean;
  /** 켜 둔 소스가 하나도 없음 */
  none: boolean;
};

/**
 * 목록 위 배너: 실패한 소스와 오래 못 가져온 상태. 꺼 둔 소스·키 없는 소스는 보지 않는다.
 * lastSuccessAt은 실패가 아닌 마지막 실행만 센다
 */
export function sourceHealth(probes: SourceProbe[], successAt: (Date | null)[], now: Date): SourceHealth {
  const active = probes.filter((p) => p.active);
  const failing = active.filter((p) => p.lastError).map((p) => ({ label: p.label, error: p.lastError! }));
  const lastSuccessAt = successAt.reduce<Date | null>((m, d) => (d && (!m || d > m) ? d : m), null);
  const stale = active.length > 0 && (!lastSuccessAt || now.getTime() - lastSuccessAt.getTime() > STALE_HOURS * 3_600_000);
  return { failing, lastSuccessAt, stale, none: active.length === 0 };
}

/** 같은 원인(예: 연결 키)으로 여러 곳이 실패하면 한 줄로 묶는다 */
export function failingLine(failing: SourceHealth["failing"]): string | null {
  if (!failing.length) return null;
  const errors = [...new Set(failing.map((f) => f.error))];
  const names = failing.length > 2 ? `${failing[0].label} 외 ${failing.length - 1}곳` : failing.map((f) => f.label).join(", ");
  return `${names}에서 공고를 가져오지 못했어요${errors.length === 1 ? ` · ${errors[0]}` : ""}`;
}

// ── 목록 주소 ─────────────────────────────

export type ListParams = { q?: string; source?: string; from?: string; status?: string; sort?: string; closed?: string; kind?: string; page?: string };
export const LIST_PARAM_KEYS = ["q", "source", "from", "status", "sort", "closed", "kind", "page"] as const satisfies readonly (keyof ListParams)[];

/** 지금 필터에 patch를 얹은 목록 주소. 빈 값은 뺀다 */
export function listHref(sp: ListParams, patch: Partial<ListParams> = {}): string {
  const next: ListParams = { ...sp, ...patch };
  const qs = new URLSearchParams();
  for (const k of LIST_PARAM_KEYS) {
    const v = next[k]?.trim();
    if (v) qs.set(k, v);
  }
  const s = qs.toString();
  return s ? `/announcements?${s}` : "/announcements";
}

/** 상세의 "목록으로"가 돌아갈 주소: 기억한 목록 주소가 공고 목록일 때만 쓴다 */
export function safeListHref(remembered: string | null | undefined): string {
  if (!remembered) return "/announcements";
  return /^\/announcements(\?[^#]*)?$/.test(remembered) ? remembered : "/announcements";
}
export const LIST_HREF_KEY = "kairos:announcements:list";

// ── 분류 단축키 ─────────────────────────────

export type TriageKey = { kind: "interested" } | { kind: "menu" } | { kind: "skip" } | { kind: "reason"; index: number } | { kind: "close" };

/**
 * 분류 바 키보드: I 관심 · X 관심 없음(사유 메뉴) · S/→ 건너뛰기 · 메뉴가 열려 있으면 1–9 사유, Esc 닫기.
 * 한글 자판이면 key가 "ㅑ"라서 code(KeyI)로 본다
 */
export function triageKey(key: string, menuOpen: boolean, reasonCount: number, code?: string): TriageKey | null {
  const k = code && /^Key[A-Z]$/.test(code) ? code.slice(3).toLowerCase() : code && /^(Digit|Numpad)[0-9]$/.test(code) ? code.slice(-1) : key.toLowerCase();
  if (menuOpen) {
    if (k === "escape") return { kind: "close" };
    const n = Number(k);
    if (Number.isInteger(n) && n >= 1 && n <= reasonCount) return { kind: "reason", index: n - 1 };
    return null;
  }
  switch (k) {
    case "i":
      return { kind: "interested" };
    case "x":
      return { kind: "menu" };
    case "s":
    case "arrowright":
      return { kind: "skip" };
    default:
      return null;
  }
}
