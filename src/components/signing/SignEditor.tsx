"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, Download, Lock, X } from "lucide-react";
import { removeDocument, reopenDocument, saveDocPlacements, signDocument } from "@/app/(app)/documents/actions";
import { buttonClass } from "@/components/ui/Button";
import { SignDocStatusChip } from "@/components/ui/StatusChip";
import { MARK_LABEL, summarizeUses, usesText, type MarkKind } from "@/lib/signing";
import type { EditorDoc, EditorMark } from "@/server/signing/docs";
import { PdfCanvas, usePdf, type PageSize } from "./usePdf";

type Item = { key: string; id: string | null; markId: string; page: number; x: number; y: number; w: number; h: number };

/** 처음 놓을 때 너비 (pt). 높이는 이미지 비율대로 */
const DEFAULT_WIDTH: Record<MarkKind, number> = { signature: 110, stamp: 46, corp_seal: 66 };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
let seq = 0;
const newKey = () => `n${++seq}`;

function markName(m: EditorMark | undefined) {
  if (!m) return "서명·도장";
  if (m.kind === "corp_seal") return MARK_LABEL.corp_seal;
  return m.usable ? `내 ${MARK_LABEL[m.kind]}` : `${m.ownerName ?? "구성원"} ${MARK_LABEL[m.kind]}`;
}

/** 문서 날인 화면: PDF는 한 번만 읽고, 놓은 것 편집은 서버 판(version)이 바뀔 때마다 새로 시작한다 */
type Message = { tone: "error" | "ok"; text: string } | null;

export function SignEditor({ doc }: { doc: EditorDoc }) {
  const pdf = usePdf(`/api/sign-docs/${doc.id}`);
  // 저장·날인 뒤 서버 판이 바뀌면 편집 상태를 새로 시작하므로, 안내 문구는 여기 둔다
  const [message, setMessage] = useState<Message>(null);
  const [page, setPage] = useState(() => (doc.placements.length ? Math.min(...doc.placements.map((p) => p.page)) : 1));
  return (
    <div className="flex flex-col gap-5">
      {pdf && "error" in pdf ? (
        <p role="alert" className="m-0 rounded-lg bg-surface px-5 py-4 text-[14px] text-urgent-text">
          {pdf.error}
        </p>
      ) : null}
      <Workspace key={doc.version} doc={doc} pdf={pdf && "doc" in pdf ? pdf : null} message={message} setMessage={setMessage} page={page} setPage={setPage} />
    </div>
  );
}

function Workspace({
  doc,
  pdf,
  message,
  setMessage,
  page,
  setPage,
}: {
  doc: EditorDoc;
  pdf: { doc: import("pdfjs-dist").PDFDocumentProxy; sizes: PageSize[] } | null;
  message: Message;
  setMessage: (m: Message) => void;
  page: number;
  setPage: (n: number) => void;
}) {
  const router = useRouter();
  const marks = useMemo(() => new Map(doc.marks.map((m) => [m.id, m])), [doc.marks]);
  const initial = useMemo<Item[]>(() => doc.placements.map((p) => ({ ...p, key: p.id })), [doc.placements]);
  const [items, setItems] = useState<Item[]>(initial);
  const [tool, setTool] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  const locked = doc.status === "signed";
  const dirty = useMemo(() => JSON.stringify(items.map(({ key: _k, ...r }) => r)) !== JSON.stringify(initial.map(({ key: _k, ...r }) => r)), [items, initial]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const tools = (["signature", "stamp", "corp_seal"] as const).map((kind) => ({ kind, mark: doc.marks.find((m) => m.kind === kind && m.usable) ?? null }));
  const size = pdf?.sizes[page - 1] ?? null;
  const payload = () => ({ docId: doc.id, version: doc.version, placements: items.map(({ key: _k, ...r }) => r) });

  function place(markId: string, fx: number, fy: number) {
    const m = marks.get(markId);
    if (!m || !size) return;
    const w = clamp(DEFAULT_WIDTH[m.kind] / size.width, 0.02, 0.9);
    const h = clamp((w * size.width * (m.height / m.width)) / size.height, 0.01, 0.9);
    const item: Item = { key: newKey(), id: null, markId, page, w, h, x: clamp(fx - w / 2, 0, 1 - w), y: clamp(fy - h / 2, 0, 1 - h) };
    setItems((xs) => [...xs, item]);
    setSelected(item.key);
    setTool(null);
    setMessage(null);
  }

  function run(fn: () => Promise<{ ok: boolean; message?: string }>, done?: string) {
    setMessage(null);
    start(async () => {
      const r = await fn();
      if (!r.ok) setMessage({ tone: "error", text: r.message ?? "다시 해 주세요" });
      else if (done) setMessage({ tone: "ok", text: done });
      router.refresh();
    });
  }

  const uses = summarizeUses(items).map((u) => ({ ...u, mark: marks.get(u.markId) }));
  const hasSeal = uses.some((u) => u.mark?.kind === "corp_seal");

  return (
    <>
      <header className="flex flex-wrap items-center gap-3">
        <Link href="/documents" className={buttonClass("soft", "sm", "px-3")}>
          <ChevronLeft size={16} strokeWidth={2.2} aria-hidden="true" />
          문서 관리
        </Link>
        <div className="flex min-w-0 flex-[1_1_240px] flex-col">
          <h1 className="m-0 truncate text-[20px] leading-[1.4] font-semibold tracking-[-0.01em]">{doc.fileName}</h1>
          <span className="text-[13px] text-ink-3">
            {doc.createdByName ?? "구성원"} 올림 · {doc.pageCount}쪽
            {locked && doc.latestResult ? ` · 날인 ${doc.latestResult.signedByName ?? "구성원"}` : ""}
          </span>
        </div>
        <SignDocStatusChip status={doc.status} />
        {locked ? (
          <>
            <button type="button" disabled={pending} onClick={() => run(() => reopenDocument(doc.id, doc.version))} className={buttonClass("outline", "md")}>
              다시 날인하기
            </button>
            <a href={`/api/sign-docs/${doc.id}?file=signed&download=1`} className={buttonClass("primary", "md")}>
              <Download size={16} strokeWidth={2.2} aria-hidden="true" />
              PDF 받기
            </a>
          </>
        ) : (
          <>
            {dirty ? (
              <button type="button" disabled={pending} onClick={() => run(() => saveDocPlacements(payload()), "저장했어요")} className={buttonClass("outline", "md")}>
                저장
              </button>
            ) : null}
            <button type="button" disabled={pending || !items.length || !pdf} onClick={() => setConfirm(true)} className={buttonClass("primary", "md")}>
              날인 완료
            </button>
          </>
        )}
      </header>
      {message ? (
        <p role={message.tone === "error" ? "alert" : "status"} className={`m-0 text-[14px] ${message.tone === "error" ? "text-urgent-text" : "text-ink-2"}`}>
          {message.text}
        </p>
      ) : null}

      <div className="flex flex-wrap items-start gap-5">
        <nav aria-label="페이지" className="flex max-h-[80dvh] flex-[0_0_88px] flex-col gap-2.5 overflow-y-auto pr-1 max-md:max-h-none max-md:flex-[1_1_100%] max-md:flex-row max-md:overflow-x-auto">
          {Array.from({ length: doc.pageCount }, (_, i) => i + 1).map((n) => {
            const count = items.filter((it) => it.page === n).length;
            return (
              <button key={n} type="button" onClick={() => setPage(n)} aria-current={n === page ? "page" : undefined} className="flex flex-none flex-col items-center gap-1">
                <span className={`block overflow-hidden rounded-[6px] border-2 bg-surface shadow-sm ${n === page ? "border-accent" : "border-transparent"}`}>
                  {pdf && n <= 80 ? <PdfCanvas doc={pdf.doc} page={n} cssWidth={68} size={pdf.sizes[n - 1]} /> : <span className="block h-[92px] w-[68px]" />}
                </span>
                <span className="text-[12px] text-ink-3">
                  {n}쪽{count ? ` · ${count}` : ""}
                </span>
              </button>
            );
          })}
        </nav>

        <PageView
          pdf={pdf}
          page={page}
          items={items.filter((it) => it.page === page)}
          marks={marks}
          locked={locked}
          tool={tool}
          selected={selected}
          onSelect={setSelected}
          onPlace={place}
          onChange={(key, r) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...r } : x)))}
          onRemove={(key) => setItems((xs) => xs.filter((x) => x.key !== key))}
        />

        <aside aria-label="넣을 것" className="flex min-w-[240px] flex-[1_1_260px] flex-col gap-3 rounded-xl border border-line bg-surface p-5 md:max-w-[300px]">
          <h2 className="m-0 text-[17px] font-bold">{locked ? "날인한 것" : "넣을 것"}</h2>
          {locked ? (
            <>
              <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[14px]">
                {uses.map((u) => (
                  <li key={u.markId}>
                    <b className="font-semibold">{markName(u.mark)}</b> <span className="text-ink-3">{usesText(u.pages, u.count)}</span>
                  </li>
                ))}
              </ul>
              <p className="m-0 flex items-start gap-2 text-[13px] leading-[1.6] text-ink-3">
                <Lock size={14} strokeWidth={2} aria-hidden="true" className="mt-1 flex-none" />
                날인을 마쳐 잠겨 있어요. 고치려면 다시 날인하기를 누르세요. 이전에 만든 PDF는 남아요.
              </p>
            </>
          ) : (
            <>
              <p className="m-0 -mt-1 text-[13px] leading-[1.6] text-ink-3">{tool ? `${markName(marks.get(tool))}을 놓을 곳을 페이지에서 눌러 주세요` : "고른 뒤 페이지를 눌러 놓아요. 끌어다 놓아도 돼요."}</p>
              {tools.map(({ kind, mark }) =>
                mark ? (
                  <button
                    key={kind}
                    type="button"
                    draggable
                    aria-pressed={tool === mark.id}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/x-sign-mark", mark.id);
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    onClick={() => setTool(tool === mark.id ? null : mark.id)}
                    className={`flex w-full items-center gap-3 rounded-lg border-[1.5px] p-2.5 text-left ${tool === mark.id ? "border-accent bg-accent-soft" : "border-line hover:bg-row-hover"}`}
                  >
                    <span className="flex h-12 w-16 flex-none items-center justify-center rounded-md bg-surface-subtle">
                      {/* eslint-disable-next-line @next/next/no-img-element -- 로그인한 사람만 받는 작은 PNG */}
                      <img src={`/api/sign-marks/${mark.id}`} alt="" className="max-h-10 max-w-14 object-contain" draggable={false} />
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="text-[14px] font-bold text-ink">{markName(mark)}</span>
                      <span className="text-[12px] text-ink-3">{kind === "corp_seal" ? "누구나 · 쓰면 기록돼요" : "나만 쓸 수 있어요"}</span>
                    </span>
                  </button>
                ) : (
                  <Link key={kind} href="/company?tab=signs" className="flex items-center justify-between gap-3 rounded-lg border-[1.5px] border-dashed border-line-strong p-3 text-[13px] text-ink-3 hover:bg-row-hover">
                    <span>{kind === "corp_seal" ? "법인 도장" : `내 ${MARK_LABEL[kind]}`}이 아직 없어요</span>
                    <span className="font-semibold text-ink">등록하기</span>
                  </Link>
                ),
              )}
              <p className="m-0 border-t border-line pt-3 text-[12.5px] leading-[1.6] text-ink-3">놓은 것은 끌어서 옮기고, 오른쪽 아래 모서리로 크기를 바꿔요. 다른 구성원의 서명·도장은 그 사람만 옮길 수 있어요.</p>
            </>
          )}
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (!window.confirm("이 문서를 목록에서 뺄까요? 파일과 사용 기록은 남아요")) return;
              start(async () => {
                const r = await removeDocument(doc.id);
                if (r.ok) router.push("/documents");
                else setMessage({ tone: "error", text: r.message });
              });
            }}
            className="mt-1 self-start text-[13px] font-medium text-ink-3 hover:text-ink"
          >
            목록에서 빼기
          </button>
        </aside>
      </div>

      {confirm ? (
        <ConfirmSign
          uses={uses.map((u) => ({ name: markName(u.mark), text: usesText(u.pages, u.count) }))}
          hasSeal={hasSeal}
          pending={pending}
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            setConfirm(false);
            run(() => signDocument(payload()), "날인한 PDF를 만들었어요");
          }}
        />
      ) : null}
    </>
  );
}

type Rect = { x: number; y: number; w: number; h: number };

function PageView({
  pdf,
  page,
  items,
  marks,
  locked,
  tool,
  selected,
  onSelect,
  onPlace,
  onChange,
  onRemove,
}: {
  pdf: { doc: import("pdfjs-dist").PDFDocumentProxy; sizes: PageSize[] } | null;
  page: number;
  items: Item[];
  marks: Map<string, EditorMark>;
  locked: boolean;
  tool: string | null;
  selected: string | null;
  onSelect: (key: string | null) => void;
  onPlace: (markId: string, fx: number, fy: number) => void;
  onChange: (key: string, r: Rect) => void;
  onRemove: (key: string) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const drag = useRef<{ key: string; mode: "move" | "resize"; sx: number; sy: number; start: Rect; ratio: number } | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.min(760, el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const size = pdf?.sizes[page - 1];
  const height = size ? (width * size.height) / size.width : width * 1.414;
  const frac = (clientX: number, clientY: number) => {
    const r = surface.current!.getBoundingClientRect();
    return { fx: (clientX - r.left) / r.width, fy: (clientY - r.top) / r.height };
  };

  return (
    <div ref={wrap} className="flex min-w-0 flex-[999_1_480px] justify-center">
      <div
        ref={surface}
        className="relative overflow-hidden rounded-[4px] bg-surface shadow-card"
        // 너비를 재기 전(첫 화면)에도 자리를 잡아 둔다
        style={width ? { width, height } : { width: "100%", maxWidth: 760, aspectRatio: "1 / 1.414" }}
        onDragOver={(e) => {
          if (!locked && e.dataTransfer.types.includes("text/x-sign-mark")) e.preventDefault();
        }}
        onDrop={(e) => {
          const id = e.dataTransfer.getData("text/x-sign-mark");
          if (!id || locked) return;
          e.preventDefault();
          const { fx, fy } = frac(e.clientX, e.clientY);
          onPlace(id, fx, fy);
        }}
      >
        {pdf && size && width ? <PdfCanvas doc={pdf.doc} page={page} cssWidth={width} size={size} className="block" /> : <span className="absolute inset-0 animate-pulse bg-track" aria-label="페이지를 불러오는 중" />}
        {!locked ? (
          <button
            type="button"
            aria-label={tool ? `${markName(marks.get(tool))} 놓기` : "선택 풀기"}
            onClick={(e) => {
              if (tool) {
                const { fx, fy } = frac(e.clientX, e.clientY);
                onPlace(tool, fx, fy);
              } else onSelect(null);
            }}
            className={`absolute inset-0 size-full ${tool ? "cursor-crosshair" : "cursor-default"}`}
            tabIndex={tool ? 0 : -1}
          />
        ) : null}
        {(size && width ? items : []).map((it) => {
          const m = marks.get(it.markId);
          const movable = !locked && !!m?.usable;
          const on = selected === it.key && movable;
          return (
            <div
              key={it.key}
              className={`absolute ${movable ? "cursor-move touch-none" : ""}`}
              style={{ left: `${it.x * 100}%`, top: `${it.y * 100}%`, width: `${it.w * 100}%`, height: `${it.h * 100}%`, outline: on ? "1.5px dashed var(--color-accent)" : !locked ? "1px dashed rgba(25,28,36,.18)" : "none", outlineOffset: 3 }}
              onPointerDown={(e) => {
                if (!movable) return;
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                onSelect(it.key);
                const resize = (e.target as HTMLElement).dataset.handle === "resize";
                drag.current = { key: it.key, mode: resize ? "resize" : "move", sx: e.clientX, sy: e.clientY, start: { x: it.x, y: it.y, w: it.w, h: it.h }, ratio: it.h / it.w };
              }}
              onPointerMove={(e) => {
                const d = drag.current;
                if (!d || d.key !== it.key || !surface.current) return;
                const r = surface.current.getBoundingClientRect();
                const dx = (e.clientX - d.sx) / r.width;
                const dy = (e.clientY - d.sy) / r.height;
                if (d.mode === "move") onChange(it.key, { ...d.start, x: clamp(d.start.x + dx, 0, 1 - d.start.w), y: clamp(d.start.y + dy, 0, 1 - d.start.h) });
                else {
                  const maxW = Math.min(1 - d.start.x, ((1 - d.start.y) / d.ratio) * 1);
                  const w = clamp(d.start.w + dx, 0.02, maxW);
                  onChange(it.key, { ...d.start, w, h: w * d.ratio });
                }
              }}
              onPointerUp={() => (drag.current = null)}
              onKeyDown={(e) => {
                if (!movable) return;
                if (e.key === "Delete" || e.key === "Backspace") {
                  e.preventDefault();
                  onRemove(it.key);
                }
              }}
              tabIndex={movable ? 0 : -1}
              role={movable ? "group" : undefined}
              aria-label={`${markName(m)}${movable ? " (Delete로 빼기)" : ""}`}
              title={!locked && !movable ? `${markName(m)} · 본인만 옮길 수 있어요` : undefined}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- 로그인한 사람만 받는 작은 PNG */}
              <img src={`/api/sign-marks/${it.markId}`} alt="" draggable={false} className="pointer-events-none size-full select-none object-fill" />
              {on ? (
                <>
                  <button
                    type="button"
                    aria-label="이 표지 빼기"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => onRemove(it.key)}
                    className="absolute -top-3.5 -right-3.5 flex size-7 items-center justify-center rounded-full bg-ink-button text-white"
                  >
                    <X size={12} strokeWidth={3} aria-hidden="true" />
                  </button>
                  <span data-handle="resize" aria-hidden="true" className="absolute -right-1.5 -bottom-1.5 size-3.5 cursor-nwse-resize rounded-[3px] border-2 border-accent bg-surface" />
                </>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ConfirmSign({ uses, hasSeal, pending, onCancel, onConfirm }: { uses: { name: string; text: string }[]; hasSeal: boolean; pending: boolean; onCancel: () => void; onConfirm: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="sign-confirm-title"
      onClose={() => {
        if (!ref.current?.open) onCancel();
      }}
      className="m-auto w-[min(440px,calc(100vw-32px))] rounded-xl border border-line bg-surface p-0 text-left text-ink shadow-card backdrop:bg-[rgba(25,28,36,0.32)]"
    >
      <div className="flex flex-col gap-4 p-6">
        <h2 id="sign-confirm-title" className="m-0 text-[20px] font-bold">
          이대로 날인할까요?
        </h2>
        <ul className="m-0 flex list-none flex-col gap-1 rounded-lg bg-surface-subtle px-4 py-3 text-[14px]">
          {uses.map((u) => (
            <li key={u.name}>
              <b className="font-semibold">{u.name}</b> <span className="text-ink-3">{u.text}</span>
            </li>
          ))}
        </ul>
        <p className="m-0 text-[14px] leading-[1.7] text-ink-2">놓은 자리에 찍은 새 PDF를 만들어요. 원본은 그대로 남고, 날인한 뒤에는 잠겨요.</p>
        {hasSeal ? <p className="m-0 rounded-lg bg-[var(--status-review-bg)] px-4 py-2.5 text-[13px] leading-[1.6] text-[var(--status-review-fg)]">법인 도장 사용이 기록돼요 (누가 · 이 문서 · 지금)</p> : null}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancel} className={buttonClass("soft", "md")}>
            취소
          </button>
          <button type="button" disabled={pending} onClick={onConfirm} className={buttonClass("primary", "md")}>
            날인하고 PDF 만들기
          </button>
        </div>
      </div>
    </dialog>
  );
}
