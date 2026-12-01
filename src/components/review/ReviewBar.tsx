"use client";

import { useState } from "react";
import { Check, MessageSquareText } from "lucide-react";
import { VerdictDialog, type VerdictMode } from "./VerdictDialog";

const pill = "inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-[14px] font-semibold whitespace-nowrap transition-colors duration-[120ms]";

/** 답하지 않은 리뷰어에게만 보이는 아래쪽 바 (공고 상세의 TriageBar와 같은 자리·모양) */
export function ReviewBar({ requestId, round, due, seen, comments, changed }: { requestId: string; round: number; due: string | null; seen: string; comments: number; changed: number | null }) {
  const [mode, setMode] = useState<VerdictMode | null>(null);
  const [note, setNote] = useState("");
  const info = [`${round}차 리뷰`, due, changed === null ? "" : changed ? `바뀐 곳 ${changed}` : "바뀐 곳 없음", comments ? `내 코멘트 ${comments}개` : ""].filter(Boolean).join(" · ");
  return (
    <>
      <div className="pointer-events-none sticky bottom-20 z-30 flex justify-center md:bottom-6">
        <div
          role="group"
          aria-label="리뷰 결과"
          className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-2 rounded-[28px] border border-line bg-surface p-2 shadow-card md:flex-nowrap md:rounded-full md:pl-5"
        >
          <span className="w-full text-center text-[13px] font-semibold text-ink-3 md:w-auto md:whitespace-nowrap">{info}</span>
          <button type="button" onClick={() => setMode("decline")} className={`${pill} text-ink-3 hover:bg-surface-subtle hover:text-ink-2`}>
            거절
          </button>
          <button type="button" onClick={() => setMode("changes")} className={`${pill} bg-[var(--status-review-bg)] text-[var(--status-review-fg)] hover:brightness-95`}>
            <MessageSquareText size={16} strokeWidth={2} aria-hidden="true" />
            수정 요청
          </button>
          <button type="button" onClick={() => setMode("approved")} className={`${pill} bg-accent text-white hover:bg-accent-hover`}>
            <Check size={16} strokeWidth={2.4} aria-hidden="true" />
            승인
          </button>
        </div>
      </div>
      {mode ? <VerdictDialog key={mode} mode={mode} requestId={requestId} seen={seen} comments={comments} note={note} onNote={setNote} onClose={() => setMode(null)} /> : null}
    </>
  );
}
