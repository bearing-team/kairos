"use client";

import { useState } from "react";
import { Check, Forward, MessageSquareText } from "lucide-react";
import { sendDelegate } from "@/app/(app)/applications/review-actions";
import { OpenFormDialog } from "@/components/tracking/FormDialog";
import { VerdictDialog, type VerdictMode } from "./VerdictDialog";

type Member = { id: string; name: string };

const pill = "inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-[14px] font-semibold whitespace-nowrap transition-colors duration-[120ms]";

/** 답하지 않은 리뷰어에게만 보이는 아래쪽 바 (공고 상세의 TriageBar와 같은 자리·모양) */
export function ReviewBar({
  requestId,
  round,
  due,
  seen,
  comments,
  changed,
  delegates,
}: {
  requestId: string;
  round: number;
  due: string | null;
  seen: string;
  comments: number;
  changed: number | null;
  /** 리뷰를 넘겨받을 수 있는 구성원 (나·담당자·이번 차수 리뷰어 빼고) */
  delegates: Member[];
}) {
  const [mode, setMode] = useState<VerdictMode | null>(null);
  const [handoff, setHandoff] = useState(false);
  const [note, setNote] = useState("");
  const info = [`${round}차 리뷰`, due, changed === null ? "" : changed ? `바뀐 곳 ${changed}` : "바뀐 곳 없음", comments ? `내 코멘트 ${comments}개` : ""].filter(Boolean).join(" · ");
  return (
    <>
      <div className="pointer-events-none sticky bottom-20 z-30 flex justify-center md:bottom-6">
        <div
          role="group"
          aria-label="리뷰 결과"
          className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-2 rounded-[24px] border border-line-strong bg-surface p-2 shadow-card md:flex-nowrap md:rounded-full md:pl-5"
        >
          <span className="w-full text-center text-[13px] font-semibold text-ink-3 md:w-auto md:whitespace-nowrap">{info}</span>
          <button type="button" onClick={() => setMode("decline")} className={`${pill} text-ink-3 hover:bg-surface-subtle hover:text-ink-2`}>
            거절
          </button>
          {delegates.length ? (
            <button type="button" onClick={() => setHandoff(true)} className={`${pill} text-ink-2 hover:bg-surface-subtle`}>
              <Forward size={16} strokeWidth={2} aria-hidden="true" />
              넘기기
            </button>
          ) : null}
          <button type="button" onClick={() => setMode("changes")} className={`${pill} bg-[var(--status-review-bg)] text-[var(--status-review-fg)] hover:brightness-95`}>
            <MessageSquareText size={16} strokeWidth={2} aria-hidden="true" />
            수정 요청
          </button>
          <button type="button" onClick={() => setMode("approved")} className={`${pill} bg-ink-button text-white hover:bg-ink-button-hover`}>
            <Check size={16} strokeWidth={2.4} aria-hidden="true" />
            승인
          </button>
        </div>
      </div>
      {handoff ? (
        <OpenFormDialog
          title="리뷰 넘기기"
          description="내 리뷰 요청은 취소되고, 고른 사람이 같은 기한으로 이어서 리뷰해요. 그 사람에게 Slack으로 알려요."
          action={(fd) => sendDelegate(requestId, fd)}
          submitLabel="넘기기"
          pendingLabel="넘기는 중"
          onClose={() => setHandoff(false)}
        >
          {() => (
            <div className="flex flex-col gap-4">
              <label className="flex flex-col gap-2 text-[14px] font-semibold">
                넘겨받을 사람
                <select name="toId" required defaultValue={delegates[0]?.id} className="h-11 rounded-md border border-line-strong bg-surface px-4 text-[14px] font-normal text-ink outline-none focus:border-accent">
                  {delegates.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-2 text-[14px] font-semibold">
                남길 말 (선택)
                <textarea
                  name="note"
                  rows={2}
                  maxLength={1000}
                  placeholder="예: 이번 주 출장이라 대신 봐 주세요. 3번 섹션 숫자만 확인하면 돼요"
                  className="rounded-md border border-line-strong bg-surface p-3 text-[14px] leading-[1.6] font-normal text-ink outline-none focus:border-accent"
                />
              </label>
            </div>
          )}
        </OpenFormDialog>
      ) : null}
      {mode ? <VerdictDialog key={mode} mode={mode} requestId={requestId} seen={seen} comments={comments} note={note} onNote={setNote} onClose={() => setMode(null)} /> : null}
    </>
  );
}
