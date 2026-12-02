"use client";

import { useMemo, useSyncExternalStore } from "react";

// 섹션 편집 중인 글을 이 브라우저에만 잠시 보관한다 (탭을 닫거나 새로고침해도 잃지 않게). 서버로 보내지 않는다.
// 저장소를 못 쓰는 브라우저(사생활 보호 등)는 조용히 건너뛴다

export type Backup = { base: string; text: string; at: number };

const key = (sectionId: string) => `kairos:section:${sectionId}`;
const EVENT = "kairos-section-backup";
const MAX_AGE = 14 * 86_400_000;

export function saveBackup(sectionId: string, b: { base: string; text: string }) {
  try {
    // 편집 중에는 화면에 다시 그릴 필요가 없으니 알리지 않는다
    localStorage.setItem(key(sectionId), JSON.stringify({ ...b, at: Date.now() } satisfies Backup));
  } catch {}
}

export function clearBackup(sectionId: string) {
  try {
    localStorage.removeItem(key(sectionId));
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

function read(sectionId: string): string | null {
  try {
    const raw = localStorage.getItem(key(sectionId));
    // 2주가 지난 글은 버린다
    if (raw && Date.now() - (Number(JSON.parse(raw)?.at) || 0) > MAX_AGE) {
      localStorage.removeItem(key(sectionId));
      return null;
    }
    return raw;
  } catch {
    return null;
  }
}

/** 남아 있는 글 (없거나 모양이 다르면 null) */
export function useBackup(sectionId: string): Backup | null {
  const raw = useSyncExternalStore(
    subscribe,
    () => read(sectionId),
    () => null,
  );
  return useMemo(() => {
    if (!raw) return null;
    try {
      const b = JSON.parse(raw) as Backup;
      return typeof b.base === "string" && typeof b.text === "string" && typeof b.at === "number" ? b : null;
    } catch {
      return null;
    }
  }, [raw]);
}
