"use client";

import { useState, useTransition } from "react";
import { Check, MessageSquare, PenLine, Reply, RotateCcw, Trash2 } from "lucide-react";
import { addComment, addReply, applySuggestion, deleteComment, setCommentResolved } from "@/app/(app)/applications/draft-actions";
import { Avatar } from "@/components/ui/Avatar";
import { useHasUnsaved } from "@/components/review/Unsaved";
import { ReplyInput, ReplyList, type ReplyView } from "./CommentReplies";
import { DiffView } from "./DiffView";

export type CommentView = {
  id: string;
  body: string;
  when: string;
  author: { id: string; name: string | null; email: string | null };
  resolved: { by: string; when: string } | null;
  replies: ReplyView[];
  /** 수정 제안: text = 바꾸자는 글, base = 제안할 때 본 본문 */
  suggestion: { text: string; base: string; applied: { by: string; when: string } | null } | null;
};

/**
 * 섹션·칸 코멘트와 답글 (F5.2). 해결은 첫 코멘트에만 한다. 열린 코멘트가 있으면 펼쳐 둔다.
 * 양식 전체를 감싼 폼 안에도 들어가므로 <form>과 name을 쓰지 않고, 입력이 바깥 폼의 "고침"으로 세이지 않게 막는다.
 * field는 칸 오른쪽에 말풍선 버튼만 두는 모양 (감싸는 쪽이 flex-wrap).
 * current는 지금 본문(수정 제안의 바탕). null이면 제안을 달거나 적용할 수 없다 (고르는 칸, 이전 버전)
 */
export function CommentThread({
  sectionId,
  title,
  comments,
  meId,
  field = false,
  current,
}: {
  sectionId: string;
  title: string;
  comments: CommentView[];
  meId: string;
  field?: boolean;
  current: string | null;
}) {
  const open = comments.filter((c) => !c.resolved);
  const [expanded, setExpanded] = useState(open.length > 0);
  // 수정 제안을 쓰는 중이면 제안할 글과 그때 본 본문
  const [draft, setDraft] = useState<{ text: string; base: string } | null>(null);
  const unsaved = useHasUnsaved();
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
      const r = await addComment(sectionId, body, draft).catch(() => ({ ok: false, message: "코멘트를 달지 못했어요. 다시 해 주세요" }));
      if (r?.ok) {
        setBody("");
        setDraft(null);
      }
      setError(r && !r.ok ? r.message : null);
    });

  /** 화면에서 본 지금 본문(current)이 그대로일 때만 바꾼다 */
  const apply = (id: string) =>
    start(async () => {
      if (current === null) return;
      const r = await applySuggestion(id, current).catch(() => ({ ok: false, message: "적용하지 못했어요. 다시 해 주세요" }));
      setIssue(r && !r.ok ? { id, message: r.message } : null);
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
            {c.body ? <p className={`m-0 text-[14px] leading-[1.6] break-words whitespace-pre-wrap ${c.resolved ? "text-ink-3" : "text-ink"}`}>{c.body}</p> : null}
            {c.suggestion ? <Suggestion s={c.suggestion} current={current} field={field} /> : null}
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
            <div className="mt-1 flex flex-wrap gap-1">
              {c.suggestion && !c.suggestion.applied && !c.resolved && current !== null ? (
                <button
                  type="button"
                  disabled={pending || unsaved}
                  title={unsaved ? "저장하지 않은 내용을 먼저 저장해 주세요" : undefined}
                  onClick={() => apply(c.id)}
                  className="inline-flex h-8 items-center gap-1 rounded-full bg-accent px-3 text-[12px] font-semibold text-white hover:bg-accent-hover disabled:opacity-45"
                >
                  <Check size={13} strokeWidth={2.4} aria-hidden="true" />
                  제안 적용
                </button>
              ) : null}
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
              {c.author.id === meId && !c.replies.length && !c.suggestion?.applied ? (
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
      {draft ? (
        <div className="flex flex-col gap-2 rounded-[12px] bg-accent-soft p-3">
          <label htmlFor={`sg-${sectionId}`} className="text-[12px] font-semibold text-accent">
            수정 제안 · 바꿀 곳을 직접 고쳐 주세요. 적용하면 이 글로 바뀌어요
          </label>
          <textarea
            id={`sg-${sectionId}`}
            rows={field ? 2 : Math.max(4, draft.text.split("\n").length + 1)}
            maxLength={field ? 5000 : 50_000}
            value={draft.text}
            onChange={(e) => setDraft({ ...draft, text: e.target.value })}
            className="w-full rounded-lg border border-line bg-surface p-3 text-[14px] leading-[1.7] text-ink outline-none [field-sizing:content] focus:border-accent"
          />
        </div>
      ) : null}
      <textarea
        id={`c-${sectionId}`}
        aria-label={draft ? `${title} 수정 제안 설명` : `${title} 코멘트`}
        rows={2}
        maxLength={4000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={draft ? "왜 바꾸면 좋은지 (선택)" : field ? "이 칸에 코멘트 남기기" : "이 섹션에 코멘트 남기기"}
        className="w-full rounded-[12px] border border-line bg-surface p-3 text-[14px] leading-[1.6] outline-none focus:border-accent"
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={add}
          disabled={adding || (draft ? draft.text.trim() === draft.base.trim() : !body.trim())}
          className="h-9 rounded-full bg-ink-button px-4 text-[13px] font-semibold text-white hover:bg-ink-2 disabled:opacity-45"
        >
          {adding ? "다는 중" : draft ? "제안 달기" : "코멘트 달기"}
        </button>
        {current !== null ? (
          <button
            type="button"
            aria-pressed={!!draft}
            onClick={() => setDraft(draft ? null : { text: current, base: current })}
            className="inline-flex h-9 items-center gap-1 rounded-full px-3 text-[13px] font-semibold text-accent hover:bg-accent-soft"
          >
            <PenLine size={14} strokeWidth={2.2} aria-hidden="true" />
            {draft ? "제안 그만 쓰기" : "수정 제안"}
          </button>
        ) : null}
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

/** 제안한 글. 적용 전에는 지금 본문과, 적용한 뒤에는 그때 본 본문과 비교한다 */
function Suggestion({ s, current, field }: { s: NonNullable<CommentView["suggestion"]>; current: string | null; field: boolean }) {
  const before = s.applied || current === null ? s.base : current;
  const moved = !s.applied && current !== null && current !== s.base;
  return (
    <div className="mt-1 flex flex-col gap-1.5">
      <span className="text-[12px] font-semibold text-accent">
        수정 제안{s.applied ? ` · ${s.applied.by}님이 적용 (${s.applied.when})` : ""}
      </span>
      {moved ? <span className="text-[12px] text-ink-3">제안한 뒤 이 {field ? "칸" : "섹션"}이 바뀌었어요. 아래는 지금 글과의 비교예요</span> : null}
      {field ? (
        <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-lg bg-surface px-3 py-2 text-[13px] leading-[1.6]">
          <dt className="font-semibold text-ink-3">{s.applied ? "그때" : "지금"}</dt>
          <dd className={`m-0 break-words whitespace-pre-wrap ${before ? "text-ink-3 line-through" : "text-ink-3"}`}>{before || "빈 칸"}</dd>
          <dt className="font-semibold text-accent">제안</dt>
          <dd className="m-0 font-semibold break-words whitespace-pre-wrap text-ink">{s.text || <span className="text-ink-3">빈 칸</span>}</dd>
        </dl>
      ) : (
        <div className="rounded-lg bg-surface">
          <DiffView before={before} after={s.text} label="수정 제안 비교" />
        </div>
      )}
    </div>
  );
}
