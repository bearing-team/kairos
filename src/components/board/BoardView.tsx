"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRightLeft, LoaderCircle, MessageSquare } from "lucide-react";
import { isMyTurn } from "@/lib/draftWork";
import { moveCard } from "@/app/(app)/applications/actions";
import { ReviewRequestDialog } from "@/components/review/ReviewRequestDialog";
import { SubmitReasonDialog } from "@/components/review/SubmitCheck";
import { submitNeedsReason } from "@/lib/review";
import { Avatar } from "@/components/ui/Avatar";
import { allowedNext } from "@/lib/transitions";
import { withRo } from "@/lib/format";
import { useDismiss } from "@/components/ui/useDismiss";
import type { ApplicationStatus } from "@/lib/status";
import type { BoardCard, BoardColumnKey } from "@/server/board";

type Column = { key: BoardColumnKey; label: string; dropStatus: ApplicationStatus; dot: string };
type Toast = { id: number; text: string; ok: boolean; link?: { href: string; label: string } };

// 결과가 나온 카드를 같은 열에 다시 놓아도 결과를 되돌리지 않는다 (되돌리기는 지원 현황에서)
const canDrop = (c: BoardCard, col: Column) => !(c.outcome !== null && col.dropStatus === "submitted") && c.status !== col.dropStatus && allowedNext(c.status).includes(col.dropStatus);

/** 칸반 (DESIGN.md 5.4). 드래그 또는 카드의 "옮기기"로 상태 변경 → 서버 검증, 실패면 원위치 + 토스트 */
export function BoardView({
  columns,
  initial,
  recommendedMore,
  meId,
  mineFirst = false,
}: {
  columns: readonly Column[];
  initial: Record<BoardColumnKey, BoardCard[]>;
  recommendedMore: number;
  meId: string;
  /** 주소에 ?mine=1 이면 "내 차례"로 시작 */
  mineFirst?: boolean;
}) {
  const [cards, setCards] = useState(initial);
  const [mine, setMine] = useState(mineFirst);
  const [dragging, setDragging] = useState<{ card: BoardCard; from: BoardColumnKey } | null>(null);
  const [over, setOver] = useState<BoardColumnKey | null>(null);
  const [dialog, setDialog] = useState<{ kind: "review" | "submit"; card: BoardCard } | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [, start] = useTransition();
  const router = useRouter();
  const seq = useRef(0);

  // 서버에서 새 목록이 오면(새로고침) 낙관적 상태를 버리고 맞춘다
  const [prevInitial, setPrevInitial] = useState(initial);
  if (prevInitial !== initial) {
    setPrevInitial(initial);
    setCards(initial);
  }

  const toast = (text: string, ok: boolean, link?: Toast["link"]) => {
    const id = ++seq.current;
    setToasts((t) => [...t, { id, text, ok, link }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), link ? 8000 : 4000);
  };

  const submitted = (card: BoardCard) => toast("오늘 제출한 것으로 저장했어요", true, { href: `/history/${card.id}`, label: "제출 정보 채우기" });

  const move = (card: BoardCard, from: BoardColumnKey, to: Column) => {
    if (!canDrop(card, to)) {
      if (card.status !== to.dropStatus) toast(`여기로는 옮길 수 없어요 (${to.label})`, false);
      return;
    }
    // 더 물어볼 것이 있으면 창을 먼저 연다. 저장하기 전에는 카드를 옮기지 않으므로 닫으면 그 자리에 있다
    if (card.status === "drafting" && to.dropStatus === "review") return setDialog({ kind: "review", card });
    if (to.dropStatus === "submitted" && submitNeedsReason(card.status, card.review?.phase ?? "unassigned")) return setDialog({ kind: "submit", card });
    const before = cards;
    // 먼저 옮겨 보여 주고, 서버가 거절하면 되돌린다
    setCards((c) => ({ ...c, [from]: c[from].filter((x) => x.id !== card.id), [to.key]: [{ ...card, status: to.dropStatus, draft: to.dropStatus === "drafting" && !card.progress ? "working" : card.draft }, ...c[to.key]] }));
    start(async () => {
      const r = await moveCard(card.id, card.status, to.dropStatus);
      if (!r?.ok) {
        setCards(before);
        toast(r?.message ?? "옮기지 못했어요", false);
      } else {
        if (to.dropStatus === "submitted") submitted(card);
        else toast(to.dropStatus === "drafting" ? "초안 작성으로 옮겼어요. 초안을 만들기 시작해요" : r.message, true);
        router.refresh();
      }
    });
  };

  const all = Object.values(cards).reduce((n, l) => n + l.length, 0);
  const mineCount = Object.values(cards).reduce((n, l) => n + l.filter((c) => isMyTurn(c, meId)).length, 0);
  const pick = (v: boolean) => {
    setMine(v);
    // 새로고침·공유해도 같은 보기로 (서버를 다시 읽지 않게 주소만 바꾼다)
    const url = new URL(location.href);
    if (v) url.searchParams.set("mine", "1");
    else url.searchParams.delete("mine");
    history.replaceState(history.state, "", url);
  };
  const tab = (on: boolean) => `h-9 rounded-full px-4 text-[14px] transition-colors duration-[120ms] ${on ? "bg-surface font-semibold text-ink shadow-sm" : "font-medium text-ink-2 hover:text-ink"}`;

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="보드 거르기" className="inline-flex rounded-full bg-surface-sunken p-1">
          <button type="button" aria-pressed={!mine} onClick={() => pick(false)} className={tab(!mine)}>
            전체 {all + recommendedMore}
          </button>
          <button type="button" aria-pressed={mine} onClick={() => pick(true)} className={tab(mine)}>
            내 차례 {mineCount}
          </button>
        </div>
        {mine ? <span className="text-[13px] text-ink-3">초안 담당이거나 리뷰할 차례인 카드만 보고 있어요</span> : null}
      </div>
      {/* 좁은 화면은 열 280 고정 가로 스크롤 (DESIGN.md 7절) */}
      <section
        aria-label="진행 보드"
        className="-mx-1 flex snap-x snap-mandatory items-start gap-4 overflow-x-auto px-1 pb-3 xl:mx-0 xl:grid xl:snap-none xl:grid-cols-4 xl:overflow-visible xl:px-0 xl:pb-0"
      >
        {columns.map((col) => {
          const list = mine ? cards[col.key].filter((c) => isMyTurn(c, meId)) : cards[col.key];
          const droppable = dragging ? canDrop(dragging.card, col) : false;
          return (
            <div
              key={col.key}
              onDragOver={(e) => {
                if (!dragging) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = droppable ? "move" : "none";
                setOver(col.key);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((o) => (o === col.key ? null : o));
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragging) move(dragging.card, dragging.from, col);
                setDragging(null);
                setOver(null);
              }}
              className={[
                "flex w-[280px] flex-none snap-start flex-col gap-3 rounded-[24px] border p-4 backdrop-blur-[24px] transition-colors duration-[120ms] xl:w-auto",
                dragging && over === col.key ? (droppable ? "border-accent bg-accent-soft" : "border-line bg-surface-sunken") : "border-[var(--glass-column-border)] bg-[var(--glass-column)]",
                dragging && !droppable && over !== col.key ? "opacity-70" : "",
              ].join(" ")}
            >
              <div className="flex items-center justify-between px-2 py-1">
                <h2 className="m-0 flex items-center gap-2 text-[15px] font-bold">
                  <span aria-hidden="true" className="size-2 rounded-full" style={{ background: col.dot }} />
                  {col.label}
                </h2>
                <span className="text-[13px] font-semibold text-ink-2">{list.length + (col.key === "recommended" && !mine ? recommendedMore : 0)}</span>
              </div>
              {list.length ? (
                list.map((c) => (
                  <Card
                    key={c.id}
                    c={c}
                    columns={columns}
                    dragging={dragging?.card.id === c.id}
                    onDragStart={() => setDragging({ card: c, from: col.key })}
                    onDragEnd={() => {
                      setDragging(null);
                      setOver(null);
                    }}
                    onMove={(to) => move(c, col.key, to)}
                  />
                ))
              ) : (
                <p className="m-0 px-2 py-6 text-center text-[13px] text-ink-3">{mine ? "내 차례인 카드가 없어요" : col.key === "recommended" ? "추천할 공고가 없어요" : "비어 있어요"}</p>
              )}
              {col.key === "recommended" && recommendedMore && !mine ? (
                <Link href="/announcements" className="px-2 text-[13px] font-semibold text-accent hover:text-accent-hover">
                  {recommendedMore}개 더 보기
                </Link>
              ) : null}
            </div>
          );
        })}
      </section>
      {dialog?.kind === "review" ? (
        <ReviewRequestDialog applicationId={dialog.card.id} onDone={() => toast("리뷰를 요청했어요", true)} onClose={() => setDialog(null)} />
      ) : null}
      {dialog?.kind === "submit" ? (
        <SubmitReasonDialog applicationId={dialog.card.id} from={dialog.card.status} onDone={() => submitted(dialog.card)} onClose={() => setDialog(null)} />
      ) : null}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex flex-col items-center gap-2 px-4 md:bottom-8">
        {toasts.map((t) => (
          <div key={t.id} role={t.ok ? "status" : "alert"} className={`pointer-events-auto rounded-full px-5 py-3 text-[14px] font-semibold shadow-card ${t.ok ? "bg-ink-button text-white" : "bg-[var(--status-review-bg)] text-urgent-text"}`}>
            {t.text}
            {t.link ? (
              <Link href={t.link.href} className="ml-3 underline underline-offset-4">
                {t.link.label}
              </Link>
            ) : null}
          </div>
        ))}
      </div>
    </>
  );
}

function Card({
  c,
  columns,
  dragging,
  onDragStart,
  onDragEnd,
  onMove,
}: {
  c: BoardCard;
  columns: readonly Column[];
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onMove: (to: Column) => void;
}) {
  const targets = columns.filter((col) => canDrop(c, col));
  const menu = useDismiss();
  const href = c.status === "drafting" || c.status === "review" ? `/applications/${c.id}/draft` : c.outcome !== null ? `/history/${c.id}` : `/announcements/${c.announcementId}`;
  const urgent = c.t.phase === "open" && c.t.urgent;
  const done = c.outcome !== null;
  // 바: 접수 전 0, 진행 중 접수 기간 경과(7일 이내 주황), 제출 후 초록 100%
  const bar = done ? 1 : c.t.phase === "open" ? c.t.progress : c.t.phase === "closed" ? 1 : 0;
  const barColor = done ? "var(--status-submitted-dot)" : urgent ? "var(--color-urgent)" : c.t.phase === "open" ? "var(--color-accent)" : "var(--color-timeline-idle)";
  const labelColor = done ? "text-[var(--status-submitted-fg)]" : urgent ? "text-urgent-text" : "text-ink-2";
  return (
    <article
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", c.id);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      className={`group flex cursor-grab flex-col gap-3.5 rounded-[18px] bg-surface p-[18px] shadow-card active:cursor-grabbing ${dragging ? "opacity-40" : done ? "opacity-70" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <Link href={href} draggable={false} className="text-[15px] leading-[1.45] font-bold text-ink hover:underline hover:underline-offset-4">
          {c.title}
        </Link>
        {c.score !== null ? <span className={`flex-none text-[15px] font-extrabold ${c.score >= 85 ? "text-accent" : "text-ink-2"}`}>{c.score}</span> : null}
      </div>
      <span className="text-[12px] text-ink-3">
        {[c.organization, c.progress ? `초안 ${c.progress.done}/${c.progress.total}` : null, c.outcome].filter(Boolean).join(" · ")}
      </span>
      {c.review ? (
        <span className="flex flex-col gap-0.5">
          <span className="text-[13px] leading-[1.5] font-semibold text-ink-2">{c.review.line}</span>
          {c.review.age ? <span className={`text-[12px] leading-[1.5] ${c.review.age.overdue ? "font-semibold text-urgent-text" : "text-ink-3"}`}>{c.review.age.text}</span> : null}
        </span>
      ) : null}
      {c.draft === "working" ? (
        <span className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--status-drafting-fg)]">
          <LoaderCircle size={14} strokeWidth={2.2} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
          초안 만드는 중
        </span>
      ) : c.draft === "failed" ? (
        <Link href={href} draggable={false} className="flex w-fit items-center gap-1.5 text-[13px] font-semibold text-urgent-text hover:underline hover:underline-offset-4">
          <AlertCircle size={14} strokeWidth={2.2} aria-hidden="true" />
          초안 만들기 실패 · 다시 시도
        </Link>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <div aria-hidden="true" className="h-1 rounded-full bg-track">
          <div className="h-1 rounded-full" style={{ width: `${bar * 100}%`, background: barColor }} />
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className={`text-[12px] font-bold ${labelColor}`}>{c.dday}</span>
          <div className="flex items-center gap-2">
            {c.openComments ? (
              <span className="flex items-center gap-1 text-[12px] font-semibold text-ink-2" title="해결 안 된 코멘트">
                <MessageSquare size={13} strokeWidth={2.2} aria-hidden="true" />
                {c.openComments}
                <span className="sr-only">개 코멘트 열림</span>
              </span>
            ) : null}
            {c.previousComments ? <span className="text-[12px] text-ink-3">이전 버전 코멘트 {c.previousComments}</span> : null}
            {targets.length ? (
              <details ref={menu} className="relative">
                <summary
                  aria-label={`${c.title} 옮기기`}
                  className="flex size-6 cursor-pointer list-none items-center justify-center rounded-full text-ink-3 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-surface-subtle hover:text-ink focus-visible:opacity-100 pointer-coarse:opacity-100 [&::-webkit-details-marker]:hidden"
                >
                  <ArrowRightLeft size={13} strokeWidth={2.2} aria-hidden="true" />
                </summary>
                <div className="absolute right-0 z-10 mt-1 flex w-40 flex-col rounded-lg border border-line bg-surface p-1 shadow-card">
                  {targets.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => {
                        if (menu.current) menu.current.open = false;
                        onMove(t);
                      }}
                      className="h-9 rounded-md px-3 text-left text-[13px] font-medium text-ink-2 hover:bg-surface-subtle"
                    >
                      {withRo(t.label)} 옮기기
                    </button>
                  ))}
                </div>
              </details>
            ) : null}
            <span className="flex -space-x-1.5">
              {c.people.length ? (
                c.people.map((p) => (
                  <span key={p.id} title={p.name ?? p.email ?? ""} className="rounded-full ring-2 ring-surface">
                    <Avatar name={p.name} email={p.email} size={24} tone="neutral" />
                  </span>
                ))
              ) : (
                <span title="담당자 없음">
                  <Avatar name={null} email={null} size={24} tone="neutral" />
                </span>
              )}
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}
