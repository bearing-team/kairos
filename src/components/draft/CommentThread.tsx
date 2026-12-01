"use client";

import { useState, useTransition } from "react";
import { Check, MessageSquare, Reply, RotateCcw, Trash2 } from "lucide-react";
import { addComment, addReply, deleteComment, setCommentResolved } from "@/app/(app)/applications/draft-actions";
import { Avatar } from "@/components/ui/Avatar";
import { ReplyInput, ReplyList, type ReplyView } from "./CommentReplies";

export type CommentView = {
  id: string;
  body: string;
  when: string;
  author: { id: string; name: string | null; email: string | null };
  resolved: { by: string; when: string } | null;
  replies: ReplyView[];
};

/**
 * 섹션·칸 코멘트와 답글 (F5.2). 해결은 첫 코멘트에만 한다. 열린 코멘트가 있으면 펼쳐 둔다.
 * 양식 전체를 감싼 폼 안에도 들어가므로 <form>과 name을 쓰지 않고, 입력이 바깥 폼의 "고침"으로 세이지 않게 막는다.
 * field는 칸 오른쪽에 말풍선 버튼만 두는 모양 (감싸는 쪽이 flex-wrap)
 */
export function CommentThread({ sectionId, title, comments, meId, field = false }: { sectionId: string; title: string; comments: CommentView[]; meId: string; field?: boolean }) {
  const open = comments.filter((c) => !c.resolved);
  const [expanded, setExpanded] = useState(open.length > 0);
  const [showResolved, setShowResolved] = useState(false);
  const [pending, start] = useTransition();
  const [adding, startAdd] = useTransition();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  // 쓰던 답글은 코멘트마다 남겨 둔다 (다른 코멘트에 답글을 열거나 접어도)
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [issue, setIssue] = useState<{ id: string; message: string } | null>(null);
  const resolvedCount = comments.length - open.length;
  const visible = showResolved ? comments : open;

  const add = () =>
    startAdd(async () => {
      const r = await addComment(sectionId, body).catch(() => ({ ok: false, message: "코멘트를 달지 못했어요. 다시 해 주세요" }));
      if (r?.ok) setBody("");
      setError(r && !r.ok ? r.message : null);
    });

  const reply = (id: string) =>
    startAdd(async () => {
      const r = await addReply(id, replies[id] ?? "").catch(() => ({ ok: false, message: "답글을 달지 못했어요. 다시 해 주세요" }));
      if (r?.ok) {
        setReplies((cur) => ({ ...cur, [id]: "" }));
        setReplyTo((cur) => (cur === id ? null : cur));
      }
      setIssue(r && !r.ok ? { id, message: r.message } : null);
    });

  /** threadId는 오류를 보여 줄 첫 코멘트 */
  const remove = (id: string, threadId: string) =>
    start(async () => {
      const r = await deleteComment(id).catch(() => ({ ok: false, message: "지우지 못했어요. 다시 해 주세요" }));
      setIssue(r && !r.ok ? { id: threadId, message: r.message } : null);
    });

  const toggle = field ? (
    <button
      type="button"
      aria-expanded={expanded}
      aria-label={`${title} 코멘트${open.length ? ` ${open.length}개 열림` : ""}`}
      onClick={() => setExpanded((v) => !v)}
      className={`inline-flex h-10 min-w-10 flex-none items-center justify-center gap-1 rounded-full px-2 text-[13px] font-semibold ${open.length ? "bg-[var(--status-review-bg)] text-[var(--status-review-fg)]" : "text-ink-3 hover:bg-surface-subtle hover:text-ink"}`}
    >
      <MessageSquare size={16} strokeWidth={2.2} aria-hidden="true" />
      {open.length || null}
    </button>
  ) : (
    <button type="button" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-2 hover:text-ink">
      <MessageSquare size={15} strokeWidth={2.2} aria-hidden="true" />
      {comments.length ? `코멘트 ${open.length ? `${open.length}개 열림` : "모두 해결됨"}${resolvedCount && open.length ? ` · 해결 ${resolvedCount}` : ""}` : "코멘트 달기"}
    </button>
  );

  const list = expanded ? (
    <div onChange={(e) => e.stopPropagation()} className={`flex w-full flex-col gap-3 ${field ? "basis-full" : "mt-3"} ${pending ? "opacity-60" : ""}`}>
      {visible.map((c) => (
        <div key={c.id} className={`flex gap-3 rounded-lg p-3 ${c.resolved ? "bg-surface-subtle" : "bg-[var(--status-review-bg)]"}`}>
          <Avatar name={c.author.name} email={c.author.email} size={28} />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-wrap items-baseline gap-x-2 text-[12px]">
              <span className="font-semibold text-ink">{c.author.name ?? c.author.email ?? "팀원"}</span>
              <span className="text-ink-3">{c.when}</span>
              {c.resolved ? (
                <span className="text-ink-3">
                  · {c.resolved.by}님이 해결 ({c.resolved.when})
                </span>
              ) : null}
            </div>
            <p className={`m-0 text-[14px] leading-[1.6] break-words whitespace-pre-wrap ${c.resolved ? "text-ink-3" : "text-ink"}`}>{c.body}</p>
            <ReplyList replies={c.replies} meId={meId} resolved={!!c.resolved} onDelete={(id) => remove(id, c.id)} />
            {replyTo === c.id && !c.resolved ? (
              <ReplyInput
                label={`${c.author.name ?? c.author.email ?? "팀원"}님 코멘트에 답글`}
                value={replies[c.id] ?? ""}
                onChange={(v) => setReplies((cur) => ({ ...cur, [c.id]: v }))}
                onSend={() => reply(c.id)}
                onCancel={() => setReplyTo(null)}
                sending={adding}
              />
            ) : null}
            {issue?.id === c.id ? (
              <span role="alert" className="text-[12px] text-urgent-text">
                {issue.message}
              </span>
            ) : null}
            <div className="mt-1 flex gap-1">
              {!c.resolved && replyTo !== c.id ? (
                <button type="button" onClick={() => setReplyTo(c.id)} className="inline-flex h-8 items-center gap-1 rounded-full bg-surface px-3 text-[12px] font-semibold text-ink-2 hover:bg-surface-sunken">
                  <Reply size={13} strokeWidth={2.2} aria-hidden="true" />
                  답글
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => start(() => setCommentResolved(c.id, !c.resolved))}
                className="inline-flex h-8 items-center gap-1 rounded-full bg-surface px-3 text-[12px] font-semibold text-ink-2 hover:bg-surface-sunken"
              >
                {c.resolved ? <RotateCcw size={13} strokeWidth={2.2} aria-hidden="true" /> : <Check size={13} strokeWidth={2.4} aria-hidden="true" />}
                {c.resolved ? "다시 열기" : "해결"}
              </button>
              {c.author.id === meId && !c.replies.length ? (
                <button
                  type="button"
                  onClick={() => remove(c.id, c.id)}
                  aria-label="코멘트 지우기"
                  className="inline-flex size-8 items-center justify-center rounded-full text-ink-3 hover:bg-surface hover:text-ink"
                >
                  <Trash2 size={13} strokeWidth={2.2} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ))}
      {resolvedCount ? (
        <button type="button" onClick={() => setShowResolved((v) => !v)} className="w-fit text-[12px] font-semibold text-ink-3 hover:text-ink-2">
          {showResolved ? "해결된 코멘트 숨기기" : `해결된 코멘트 ${resolvedCount}개 보기`}
        </button>
      ) : null}
      <textarea
        id={`c-${sectionId}`}
        aria-label={`${title} 코멘트`}
        rows={2}
        maxLength={4000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={field ? "이 칸에 코멘트 남기기" : "이 섹션에 코멘트 남기기"}
        className="w-full rounded-[12px] border border-line bg-surface p-3 text-[14px] leading-[1.6] outline-none focus:border-accent"
      />
      <div className="flex items-center gap-2">
        <button type="button" onClick={add} disabled={adding || !body.trim()} className="h-9 rounded-full bg-ink-button px-4 text-[13px] font-semibold text-white hover:bg-ink-2 disabled:opacity-45">
          {adding ? "다는 중" : "코멘트 달기"}
        </button>
        {error ? (
          <span role="alert" className="text-[12px] text-urgent-text">
            {error}
          </span>
        ) : null}
      </div>
    </div>
  ) : null;

  if (field)
    return (
      <>
        {toggle}
        {list}
      </>
    );
  return (
    <div className="mt-5 border-t border-line pt-4">
      {toggle}
      {list}
    </div>
  );
}
