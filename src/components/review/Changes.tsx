"use client";

import { createContext, useContext, useEffect, useEffectEvent, useMemo, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { GitCompareArrows } from "lucide-react";
import type { Change } from "@/lib/review";

type View = "all" | "mine" | "approval";
type Ctx = { view: View; setView: (v: View) => void; before: ReadonlyMap<string, string>; mine: { round: number; count: number } | null; approval: number };

const Changes = createContext<Ctx>({ view: "all", setView: () => {}, before: new Map(), mine: null, approval: 0 });

/**
 * 초안에서 바뀐 곳만 보기. 주소를 바꾸지 않고 화면에서만 거르고, 나머지 섹션·칸은 없애지 않고 숨긴다 (저장하지 않은 입력이 남게).
 * mine은 답하지 않은 리뷰어가 지난번에 본 뒤 바뀐 곳(처음부터 이것만 보여 준다), approval은 승인 뒤 바뀐 곳.
 * roundId(차수)가 바뀌면 고른 보기를 잊는다
 */
export function ChangesProvider({ roundId, mine, approval, children }: { roundId: string | null; mine: { round: number; changes: Change[] } | null; approval: Change[]; children: ReactNode }) {
  const [choice, setChoice] = useState<{ roundId: string | null; view: View } | null>(null);
  const picked: View = choice && choice.roundId === roundId ? choice.view : mine ? "mine" : "all";
  const changes = picked === "mine" ? mine?.changes : picked === "approval" ? approval : undefined;
  // 바뀐 곳이 없으면 빈 화면 대신 전체를 보여 준다
  const view: View = changes?.length ? picked : "all";

  const value = useMemo<Ctx>(
    () => ({
      view,
      setView: (v) => setChoice({ roundId, view: v }),
      before: new Map((view === "all" ? [] : (changes ?? [])).map((c) => [c.id, c.before])),
      mine: mine && { round: mine.round, count: mine.changes.length },
      approval: approval.length,
    }),
    [view, changes, roundId, mine, approval],
  );

  // 숨긴 섹션·칸으로 가는 링크(목차·코멘트·요청)면 전체를 펼친 뒤 그 자리로 간다
  const reveal = useEffectEvent((hash: string) => {
    const el = /^#sec-\d+$/.test(hash) ? document.getElementById(hash.slice(1)) : null;
    if (!el?.hidden) return;
    flushSync(() => setChoice({ roundId, view: "all" }));
    el.scrollIntoView();
  });
  useEffect(() => {
    const onHash = () => reveal(location.hash);
    const onClick = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href*="#sec-"]') : null;
      if (a && a.pathname === location.pathname) reveal(a.hash);
    };
    // 링크로 들어왔을 때. 이 뒤로는 주소에 남은 위치를 다시 보지 않는다 (바뀐 곳만 보기를 다시 누를 수 있게)
    const first = requestAnimationFrame(onHash);
    window.addEventListener("hashchange", onHash);
    document.addEventListener("click", onClick);
    return () => {
      cancelAnimationFrame(first);
      window.removeEventListener("hashchange", onHash);
      document.removeEventListener("click", onClick);
    };
  }, []);

  return <Changes.Provider value={value}>{children}</Changes.Provider>;
}

/** 바뀐 곳만 볼 때 이 섹션·칸을 숨길지, 무엇과 비교할지 (비교하지 않으면 undefined) */
export function useChange(sectionId: string): { hidden: boolean; before: string | undefined } {
  const { view, before } = useContext(Changes);
  return { hidden: view !== "all" && !before.has(sectionId), before: before.get(sectionId) };
}

const pill = "inline-flex h-9 flex-none items-center rounded-full px-4 text-[13px] font-semibold";

/** 초안 위의 안내 줄: 무엇만 보고 있는지 알려 주고 전체로 바꾼다 */
export function ChangesBar() {
  const { view, setView, mine, approval } = useContext(Changes);
  if (!mine && view === "all") return null;
  const text =
    view === "approval"
      ? `승인 뒤 바뀐 곳 ${approval}만 보고 있어요`
      : !mine?.count
        ? "지난번에 본 뒤 바뀐 곳이 없어요"
        : view === "mine"
          ? `지난번에 본 뒤 바뀐 곳 ${mine.count}만 보고 있어요`
          : `지난번에 본 뒤 바뀐 곳 ${mine.count}`;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-5">
      <p role="status" className="m-0 flex min-w-0 items-start gap-2 text-[14px] leading-[1.6] font-semibold text-ink">
        <GitCompareArrows size={18} strokeWidth={2.2} aria-hidden="true" className="mt-0.5 flex-none text-accent" />
        <span>
          {text}
          {view !== "approval" && mine ? <span className="block text-[13px] font-normal text-ink-3">{mine.round}차 리뷰 때 본 내용과 비교했어요</span> : null}
        </span>
      </p>
      {view !== "all" ? (
        <button type="button" onClick={() => setView("all")} className={`${pill} bg-surface-subtle text-ink-2 hover:bg-surface-sunken`}>
          전체 보기
        </button>
      ) : mine?.count ? (
        <button type="button" onClick={() => setView("mine")} className={`${pill} bg-accent-soft text-accent`}>
          바뀐 곳만 보기
        </button>
      ) : null}
    </div>
  );
}

/** "지금" 패널: 승인 뒤 바뀐 곳과 바뀐 곳 보기 */
export function ApprovalChanges({ titles }: { titles: string[] }) {
  const { view, setView } = useContext(Changes);
  if (!titles.length) return null;
  const on = view === "approval";
  return (
    <div className="flex flex-col items-start gap-1 rounded-lg bg-check-bg px-3 py-2 text-[13px] leading-[1.6] text-check-fg">
      <span className="font-semibold">승인 뒤 바뀐 곳 {titles.length}</span>
      <span>{titles.join(", ")}</span>
      <button type="button" onClick={() => setView(on ? "all" : "approval")} className="font-semibold underline underline-offset-2">
        {on ? "전체 보기" : "바뀐 곳 보기"}
      </button>
    </div>
  );
}
