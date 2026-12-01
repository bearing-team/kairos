"use client";

import { Trash2 } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";

export type ReplyView = { id: string; body: string; when: string; author: { id: string; name: string | null; email: string | null } };

/** 첫 코멘트 아래의 답글 목록 (한 단계만) */
export function ReplyList({ replies, meId, resolved, onDelete }: { replies: ReplyView[]; meId: string; resolved: boolean; onDelete: (id: string) => void }) {
  if (!replies.length) return null;
  return (
    <ul aria-label="답글" className="m-0 mt-2 flex list-none flex-col gap-3 border-l-2 border-line-strong p-0 pl-3">
      {replies.map((r) => (
        <li key={r.id} className="flex gap-2">
          <Avatar name={r.author.name} email={r.author.email} size={24} />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-x-2 text-[12px]">
              <span className="font-semibold text-ink">{r.author.name ?? r.author.email ?? "팀원"}</span>
              <span className="text-ink-3">{r.when}</span>
              {r.author.id === meId ? (
                <button type="button" onClick={() => onDelete(r.id)} aria-label="답글 지우기" className="ml-auto inline-flex size-8 items-center justify-center rounded-full text-ink-3 hover:bg-surface hover:text-ink">
                  <Trash2 size={13} strokeWidth={2.2} aria-hidden="true" />
                </button>
              ) : null}
            </div>
            <p className={`m-0 text-[14px] leading-[1.6] break-words whitespace-pre-wrap ${resolved ? "text-ink-3" : "text-ink"}`}>{r.body}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** 답글 입력. 양식 전체를 감싼 폼 안에도 들어가므로 <form>과 name을 쓰지 않는다 */
export function ReplyInput({ label, value, onChange, onSend, onCancel, sending }: { label: string; value: string; onChange: (v: string) => void; onSend: () => void; onCancel: () => void; sending: boolean }) {
  return (
    <div className="mt-2 flex flex-col gap-2">
      <textarea
        autoFocus
        aria-label={label}
        rows={2}
        maxLength={4000}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="답글 남기기 (고치지 않는다면 이유를 적어 주세요)"
        className="w-full rounded-[12px] border border-line bg-surface p-3 text-[14px] leading-[1.6] outline-none focus:border-accent"
      />
      <div className="flex gap-1">
        <button type="button" onClick={onSend} disabled={sending || !value.trim()} className="h-8 rounded-full bg-ink-button px-3 text-[12px] font-semibold text-white hover:bg-ink-2 disabled:opacity-45">
          {sending ? "다는 중" : "답글 달기"}
        </button>
        <button type="button" onClick={onCancel} className="h-8 rounded-full px-3 text-[12px] font-semibold text-ink-2 hover:bg-surface">
          취소
        </button>
      </div>
    </div>
  );
}
