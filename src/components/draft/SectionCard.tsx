"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { useDismiss } from "@/components/ui/useDismiss";
import { AlertCircle, ChevronDown, History, PenLine, RotateCcw } from "lucide-react";
import { regenerateSection, saveSection, type DraftActionState } from "@/app/(app)/applications/draft-actions";
import { buttonClass } from "@/components/ui/Button";
import { OpenFormDialog } from "@/components/tracking/FormDialog";
import { charCount } from "@/lib/needsCheck";
import { formatKstRelative } from "@/lib/format";
import { useChange } from "@/components/review/Changes";
import { useMarkUnsaved } from "@/components/review/Unsaved";
import { SectionHelpButton } from "@/components/requests/HelpRequest";
import { CheckText } from "./CheckText";
import { DiffView } from "./DiffView";
import { CommentThread, type CommentView } from "./CommentThread";
import { clearBackup, saveBackup, useBackup } from "./sectionBackup";

export type SectionView = {
  id: string;
  order: number;
  title: string;
  guidance: string | null;
  limitChars: number | null;
  content: string;
  status: "empty" | "generating" | "done" | "failed";
  error: string | null;
  needsCheck: string[];
  generatedBy: string | null;
  aiContent: string | null;
};

const REWRITE = [
  { mode: "again", label: "다시 쓰기" },
  { mode: "detail", label: "더 구체적으로" },
  { mode: "shorter", label: "짧게" },
  { mode: "criteria", label: "평가 기준 반영" },
] as const;
type Mode = (typeof REWRITE)[number]["mode"];

function Counter({ n, limit }: { n: number; limit: number | null }) {
  const over = limit !== null && n > limit;
  return (
    <span className={`text-[13px] tabular-nums ${over ? "font-semibold text-urgent-text" : "text-ink-3"}`}>
      {n.toLocaleString("ko-KR")}
      {limit ? ` / ${limit.toLocaleString("ko-KR")}자` : "자"}
    </span>
  );
}

/** live = 최신 버전 (수정 제안을 달고 적용할 수 있다) */
export function SectionCard({ s, llm, comments, meId, live }: { s: SectionView; llm: boolean; comments: CommentView[]; meId: string; live: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [comparing, setComparing] = useState(false);
  const edited = !!s.aiContent && s.aiContent !== s.content;
  const [text, setText] = useState(s.content);
  // 편집을 시작할 때 본 내용. 저장할 때 서버가 지금 내용과 비교한다 (그 사이 다른 사람이 고쳤으면 덮어쓰지 않게)
  const [base, setBase] = useState(s.content);
  const [conflict, setConflict] = useState<{ current: string } | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const [saveState, save, saving] = useActionState<DraftActionState, FormData>(async (prev, fd) => {
    const r = await saveSection(s.id, prev, fd);
    if (r?.ok) {
      clearBackup(s.id);
      setConflict(null);
      setEditing(false);
    } else if (r?.conflict) {
      setConflict(r.conflict);
      router.refresh();
    }
    return r;
  }, null);
  const [pending, start] = useTransition();
  const [rewriteMsg, setRewriteMsg] = useState<string | null>(null);
  const [confirmMode, setConfirmMode] = useState<Mode | null>(null);
  const busy = s.status === "generating" || pending;
  const menu = useDismiss();
  const dirty = editing && text !== base;
  useMarkUnsaved(s.id, dirty);
  const { hidden, before } = useChange(s.id);
  const backup = useBackup(s.id);
  // 탭을 닫았다 다시 열었을 때 남은 글. 지금 내용과 같으면 보여 주지 않는다
  const restorable = !editing && backup && backup.text !== s.content ? backup : null;

  const rewrite = (mode: Mode) =>
    start(async () => {
      const r = await regenerateSection(s.id, mode);
      setRewriteMsg(r && !r.ok ? r.message : null);
    });
  // 사람이 고친 글은 다시 쓰면 사라지므로 먼저 묻는다
  const askRewrite = (mode: Mode) => (s.generatedBy === "human" && s.content.trim() ? setConfirmMode(mode) : rewrite(mode));

  const startEditing = (from: { base: string; text: string }) => {
    setBase(from.base);
    setText(from.text);
    setConflict(null);
    setEditing(true);
  };
  const cancel = () => {
    if (text !== base && !window.confirm("고친 내용을 버릴까요?")) return;
    clearBackup(s.id);
    setText(s.content);
    setConflict(null);
    setEditing(false);
  };
  const change = (v: string) => {
    setText(v);
    if (v === base) clearBackup(s.id);
    else saveBackup(s.id, { base, text: v });
  };

  return (
    <section id={`sec-${s.order}`} hidden={hidden} aria-labelledby={`sec-${s.order}-t`} className="scroll-mt-8 rounded-xl border border-line bg-surface p-6">
      <header className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <h2 id={`sec-${s.order}-t`} className="m-0 min-w-0 flex-1 text-[18px] leading-[1.4] font-bold">
          {s.title}
        </h2>
        <div className="flex items-center gap-3">
          <Counter n={charCount(editing ? text : s.content)} limit={s.limitChars} />
          {llm && !editing ? (
            <details ref={menu} className="relative">
              <summary
                aria-disabled={busy}
                className={`flex h-9 cursor-pointer list-none items-center gap-1 rounded-full bg-surface-subtle px-3 text-[13px] font-semibold text-ink-2 hover:bg-surface-sunken [&::-webkit-details-marker]:hidden ${busy ? "pointer-events-none opacity-45" : ""}`}
              >
                <RotateCcw size={14} strokeWidth={2.2} aria-hidden="true" />
                다시 쓰기
                <ChevronDown size={14} strokeWidth={2.2} aria-hidden="true" />
              </summary>
              <div className="absolute right-0 z-10 mt-2 flex w-40 flex-col rounded-lg border border-line bg-surface p-1 shadow-card">
                {REWRITE.map((r) => (
                  <button
                    key={r.mode}
                    type="button"
                    onClick={() => {
                      if (menu.current) menu.current.open = false;
                      askRewrite(r.mode);
                    }}
                    className="h-9 rounded-md px-3 text-left text-[13px] font-medium text-ink-2 hover:bg-surface-subtle"
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </details>
          ) : null}
        </div>
      </header>

      {s.guidance ? <p className="m-0 mt-2 text-[13px] leading-[1.6] text-ink-3">작성 요령 · {s.guidance}</p> : null}

      {restorable ? (
        <div role="status" className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-check-bg px-4 py-3 text-[13px] text-check-fg">
          <History size={16} strokeWidth={2.2} aria-hidden="true" className="flex-none" />
          <span className="min-w-0 flex-1 font-semibold">저장하지 않은 글이 있어요 · {formatKstRelative(new Date(restorable.at), new Date())}</span>
          <button type="button" onClick={() => startEditing(restorable)} className="h-8 rounded-full bg-surface px-3 font-semibold text-ink hover:bg-surface-subtle">
            이어 쓰기
          </button>
          <button type="button" onClick={() => clearBackup(s.id)} className="h-8 rounded-full px-3 font-semibold hover:underline">
            버리기
          </button>
        </div>
      ) : null}

      <div className="mt-5">
        {s.status === "generating" || pending ? (
          <div className="flex flex-col gap-2" aria-live="polite">
            <span className="text-[13px] font-semibold text-[var(--status-drafting-fg)]">AI가 이 섹션을 쓰는 중이에요</span>
            {[92, 100, 84, 96, 60].map((w, i) => (
              <span key={i} className="h-3.5 animate-pulse rounded-full bg-surface-subtle" style={{ width: `${w}%` }} />
            ))}
          </div>
        ) : editing ? (
          <form ref={form} action={save} className="flex flex-col gap-3">
            <input type="hidden" name="base" value={base} />
            <label htmlFor={`ta-${s.id}`} className="sr-only">
              {s.title} 본문
            </label>
            <textarea
              id={`ta-${s.id}`}
              name="content"
              value={text}
              onChange={(e) => change(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
                  e.preventDefault();
                  if (!saving) form.current?.requestSubmit();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  cancel();
                }
              }}
              // 글 길이만큼 늘어난다 (지원하지 않는 브라우저는 줄 수로)
              rows={Math.max(10, text.split("\n").length + 2)}
              className="min-h-[16rem] w-full rounded-[12px] border border-line bg-surface p-4 text-[15px] leading-[1.75] text-ink outline-none [field-sizing:content] focus:border-accent"
            />
            {conflict ? (
              <div role="alert" className="flex flex-col gap-3 rounded-lg border border-[var(--status-review-dot)] bg-[var(--status-review-bg)] p-4">
                <p className="m-0 text-[14px] leading-[1.6] font-semibold text-urgent-text">그 사이 다른 사람이 이 섹션을 고쳤어요. 내 글은 아직 저장하지 않았어요.</p>
                <p className="m-0 text-[13px] text-ink-2">초록색은 내 글에만 있는 줄, 취소선은 지금 저장된 글에만 있는 줄이에요.</p>
                <div className="rounded-lg bg-surface">
                  <DiffView before={conflict.current} after={text} label="지금 저장된 글과 내 글 비교" />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      // 지금 저장된 글을 본 것으로 하고 내 글로 저장
                      flushSync(() => setBase(conflict.current));
                      form.current?.requestSubmit();
                    }}
                    className={buttonClass("primary", "sm")}
                  >
                    내 글로 저장
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!window.confirm("내 글을 버리고 지금 저장된 글을 불러올까요?")) return;
                      setBase(conflict.current);
                      change(conflict.current);
                      setConflict(null);
                    }}
                    className={buttonClass("soft", "sm")}
                  >
                    지금 저장된 글 불러오기
                  </button>
                </div>
              </div>
            ) : null}
            {/* 긴 섹션에서도 저장 줄이 보이게 화면 아래에 붙인다 (모바일은 하단 탭바 위) */}
            <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 -mx-2 flex flex-wrap items-center gap-2 rounded-xl bg-surface/95 px-2 py-2 backdrop-blur md:bottom-0">
              <button type="submit" disabled={saving} className={buttonClass("primary", "sm")}>
                {saving ? "저장하는 중" : "저장하기"}
              </button>
              <button type="button" onClick={cancel} className="h-9 rounded-full px-4 text-[14px] font-semibold text-ink-2 hover:bg-surface-subtle">
                취소
              </button>
              <span className="hidden text-[12px] text-ink-3 md:inline">⌘/Ctrl+S 저장 · Esc 취소</span>
              {saveState && !saveState.ok && !saveState.conflict ? (
                <span role="alert" className="text-[12px] text-urgent-text">
                  {saveState.message}
                </span>
              ) : null}
            </div>
            <p className="m-0 text-[12px] text-ink-3">모르는 숫자·실적은 【확인 필요: 무엇】처럼 남겨 두면 노란색으로 표시돼요. 쓰던 글은 이 브라우저에 잠시 보관돼요.</p>
          </form>
        ) : (
          <div className="flex flex-col gap-4">
            {s.error ? (
              <div role="alert" className="flex flex-wrap items-start gap-2 rounded-lg bg-surface-subtle p-3 text-[13px] leading-[1.6] text-urgent-text">
                <AlertCircle size={16} strokeWidth={2.2} aria-hidden="true" className="mt-0.5 flex-none" />
                <span className="min-w-0 flex-1">
                  {s.content.trim() ? "다시 쓰지 못했어요. 쓴 글은 그대로예요. " : "초안을 쓰지 못했어요. "}
                  {s.error}
                </span>
                {llm && !s.content.trim() ? (
                  <button type="button" disabled={busy} onClick={() => rewrite("again")} className="h-8 flex-none rounded-full bg-surface px-3 font-semibold text-ink hover:bg-surface-sunken">
                    다시 쓰기
                  </button>
                ) : null}
              </div>
            ) : null}
            {comparing && edited ? (
              <DiffView before={s.aiContent!} after={s.content} label="AI 초안과 비교" />
            ) : before !== undefined ? (
              <div className="flex flex-col gap-2">
                <p className="m-0 text-[13px] text-ink-3">{!before ? "그때는 비어 있었어요" : !s.content ? "내용을 모두 지웠어요" : "초록색은 추가한 줄, 취소선은 지운 줄이에요"}</p>
                <DiffView before={before} after={s.content} label="바뀐 내용" />
              </div>
            ) : s.content ? (
              <CheckText content={s.content} />
            ) : !s.error ? (
              <p className="m-0 text-[14px] text-ink-3">아직 비어 있어요.</p>
            ) : null}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => startEditing({ base: s.content, text: s.content })}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-surface-subtle px-4 text-[13px] font-semibold text-ink-2 hover:bg-surface-sunken"
              >
                <PenLine size={14} strokeWidth={2.2} aria-hidden="true" />
                {s.content ? "직접 고치기" : "직접 쓰기"}
              </button>
              <SectionHelpButton sectionId={s.id} title={s.title} />
              {edited ? (
                <button type="button" aria-pressed={comparing} onClick={() => setComparing((v) => !v)} className="h-9 rounded-full px-3 text-[13px] font-semibold text-accent hover:bg-accent-soft">
                  {comparing ? "비교 닫기" : "AI 초안과 비교"}
                </button>
              ) : s.generatedBy === "human" ? (
                <span className="text-[12px] text-ink-3">사람이 쓴 내용</span>
              ) : null}
              {rewriteMsg ? (
                <span role="alert" className="text-[12px] text-urgent-text">
                  {rewriteMsg}
                </span>
              ) : null}
            </div>
          </div>
        )}
      </div>
      <CommentThread sectionId={s.id} title={s.title} comments={comments} meId={meId} current={live && !busy ? s.content : null} />
      {confirmMode ? (
        <OpenFormDialog
          title="직접 고친 글을 AI가 다시 쓸까요?"
          description="지금 글은 AI가 새로 쓴 글로 바뀌고 되돌릴 수 없어요. 남겨 둘 문장이 있으면 먼저 복사해 두세요."
          action={async () => {
            const r = await regenerateSection(s.id, confirmMode);
            return r && !r.ok ? { ok: false, message: r.message } : { ok: true, message: "" };
          }}
          submitLabel={REWRITE.find((r) => r.mode === confirmMode)!.label}
          pendingLabel="시작하는 중"
          onClose={() => setConfirmMode(null)}
        />
      ) : null}
    </section>
  );
}
