"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { uploadMark } from "@/app/(app)/company/sign-actions";
import { buttonClass } from "@/components/ui/Button";
import { MARK_LABEL, type MarkKind } from "@/lib/signing";
import { imageFileToMark, toPngBlob, trimCanvas } from "./image";

type Mode = "draw" | "image";
const INK = "#1b1f3b";

/** 서명·도장 등록 창. 서명은 직접 그리기와 이미지 올리기, 도장은 이미지 올리기만 */
export function MarkDialog({ kind, initialMode, onClose }: { kind: MarkKind; initialMode: Mode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<Mode>(kind === "signature" ? initialMode : "image");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const getCanvas = useRef<() => HTMLCanvasElement | null>(() => null);
  const register = useCallback((fn: () => HTMLCanvasElement | null) => {
    getCanvas.current = fn;
  }, []);

  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  function save() {
    setError(null);
    const canvas = getCanvas.current();
    if (!canvas) {
      setError(mode === "draw" ? "서명을 그려 주세요" : "이미지를 골라 주세요");
      return;
    }
    start(async () => {
      const blob = await toPngBlob(canvas);
      if (!blob) {
        setError("이미지를 만들지 못했어요. 다시 해 주세요");
        return;
      }
      const fd = new FormData();
      fd.set("kind", kind);
      fd.set("image", blob, `${kind}.png`);
      const r = await uploadMark(fd);
      if (!r.ok) {
        setError(r.message);
        return;
      }
      router.refresh();
      onClose();
    });
  }

  const title = kind === "corp_seal" ? "법인 도장 등록" : `${MARK_LABEL[kind]} 등록`;
  return (
    <dialog
      ref={ref}
      aria-labelledby="mark-dialog-title"
      onClose={() => {
        if (!ref.current?.open) onClose();
      }}
      className="m-auto max-h-[calc(100dvh-32px)] w-[min(560px,calc(100vw-32px))] overflow-y-auto rounded-xl border border-line bg-surface p-0 text-left text-ink shadow-card backdrop:bg-[rgba(25,28,36,0.32)]"
    >
      <div className="flex flex-col gap-5 p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id="mark-dialog-title" className="m-0 text-[20px] leading-[1.4] font-bold">
              {title}
            </h2>
            <p className="m-0 text-[13px] leading-[1.6] text-ink-3">투명 바탕 PNG로 저장돼요. 바꾸면 이전 것은 지우지 않고 보관해요.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="닫기" className="flex size-11 flex-none items-center justify-center rounded-full text-ink-3 hover:bg-surface-subtle md:size-9">
            <X size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        {kind === "signature" ? (
          <div role="tablist" aria-label="등록 방법" className="flex w-fit gap-1 rounded-full bg-surface-sunken p-1">
            {(["draw", "image"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => {
                  setMode(m);
                  setError(null);
                }}
                className={`flex h-8 items-center rounded-full px-4 text-[14px] ${mode === m ? "bg-surface font-semibold text-ink shadow-sm" : "font-medium text-ink-2"}`}
              >
                {m === "draw" ? "직접 그리기" : "이미지 올리기"}
              </button>
            ))}
          </div>
        ) : null}

        {mode === "draw" ? <DrawPad register={register} /> : <ImagePick kind={kind} register={register} />}

        {error ? (
          <p role="alert" className="m-0 text-[13px] text-urgent-text">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={buttonClass("soft", "md")}>
            취소
          </button>
          <button type="button" onClick={save} disabled={pending} className={buttonClass("primary", "md")}>
            {pending ? "저장하는 중" : `이 ${kind === "signature" ? "서명" : "도장"}으로 저장`}
          </button>
        </div>
      </div>
    </dialog>
  );
}

type Point = { x: number; y: number };

function DrawPad({ register }: { register: (fn: () => HTMLCanvasElement | null) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Point[][]>([]);
  const drawing = useRef<Point[] | null>(null);
  const [count, setCount] = useState(0);

  function redraw() {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3 * (c.width / c.clientWidth);
    for (const s of [...strokes.current, ...(drawing.current ? [drawing.current] : [])]) {
      ctx.beginPath();
      s.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      if (s.length === 1) ctx.lineTo(s[0].x + 0.1, s[0].y);
      ctx.stroke();
    }
  }

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    // 창이 열리기 전에는 크기가 0이라, 크기가 정해질 때마다 맞추고 다시 그린다 (점은 비율로 옮긴다)
    const fit = () => {
      const ratio = Math.min(3, window.devicePixelRatio || 1);
      const w = Math.round(c.clientWidth * ratio);
      const h = Math.round(c.clientHeight * ratio);
      if (!w || !h || (w === c.width && h === c.height)) return;
      const kx = c.width ? w / c.width : 1;
      const ky = c.height ? h / c.height : 1;
      strokes.current = strokes.current.map((s) => s.map((p) => ({ x: p.x * kx, y: p.y * ky })));
      c.width = w;
      c.height = h;
      redraw();
    };
    const ro = new ResizeObserver(fit);
    ro.observe(c);
    fit();
    register(() => (strokes.current.length && canvas.current ? trimCanvas(canvas.current, 8) : null));
    return () => ro.disconnect();
  }, [register]);

  const at = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const r = e.currentTarget.getBoundingClientRect();
    const k = e.currentTarget.width / r.width;
    return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k };
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <canvas
          ref={canvas}
          aria-label="서명을 그리는 곳"
          className="block h-[200px] w-full cursor-crosshair touch-none rounded-lg border-[1.5px] border-dashed border-line-strong bg-surface"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drawing.current = [at(e)];
            redraw();
          }}
          onPointerMove={(e) => {
            if (!drawing.current) return;
            drawing.current.push(at(e));
            redraw();
          }}
          onPointerUp={() => {
            if (drawing.current) strokes.current.push(drawing.current);
            drawing.current = null;
            setCount(strokes.current.length);
            redraw();
          }}
        />
        {count === 0 ? <span className="pointer-events-none absolute top-3 left-4 text-[12px] text-ink-3">마우스나 손가락으로 그려 주세요</span> : null}
        <span aria-hidden="true" className="pointer-events-none absolute right-6 bottom-9 left-6 border-t border-line" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={!count}
          onClick={() => {
            strokes.current = [];
            setCount(0);
            redraw();
          }}
          className={buttonClass("outline", "sm")}
        >
          지우고 다시
        </button>
        <button
          type="button"
          disabled={!count}
          onClick={() => {
            strokes.current.pop();
            setCount(strokes.current.length);
            redraw();
          }}
          className={buttonClass("outline", "sm")}
        >
          되돌리기
        </button>
      </div>
    </div>
  );
}

function ImagePick({ kind, register }: { kind: MarkKind; register: (fn: () => HTMLCanvasElement | null) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [clear, setClear] = useState(true);
  const [preview, setPreview] = useState<{ canvas: HTMLCanvasElement; url: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    register(() => preview?.canvas ?? null);
  }, [register, preview]);

  useEffect(() => {
    let alive = true;
    if (!file) return;
    imageFileToMark(file, clear)
      .then((c) => {
        if (!alive) return;
        if (!c) {
          setPreview(null);
          setProblem("보이는 부분이 없어요. 바탕 지우기를 끄거나 다른 이미지를 골라 주세요");
          return;
        }
        setProblem(null);
        setPreview({ canvas: c, url: c.toDataURL("image/png") });
      })
      .catch(() => alive && setProblem("이미지를 읽지 못했어요. PNG·JPG로 골라 주세요"));
    return () => {
      alive = false;
    };
  }, [file, clear]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex h-[200px] items-center justify-center rounded-lg bg-surface-subtle">
        {/* eslint-disable-next-line @next/next/no-img-element -- 브라우저에서 만든 미리보기 */}
        {preview ? <img src={preview.url} alt="미리보기" className="max-h-[170px] max-w-[85%] object-contain" /> : <span className="px-6 text-center text-[13px] text-ink-3">{problem ?? (kind === "signature" ? "흰 종이에 쓴 서명 사진이나 스캔을 골라 주세요" : "흰 종이에 찍은 도장 사진이나 스캔을 골라 주세요")}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className={buttonClass("outline", "sm", "cursor-pointer")}>
          {file ? "다른 이미지 고르기" : "이미지 고르기"}
          <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <label className="inline-flex items-center gap-2 text-[13px] text-ink-2">
          <input type="checkbox" checked={clear} onChange={(e) => setClear(e.target.checked)} className="size-4 accent-[var(--color-accent)]" />
          흰 바탕 지우기
        </label>
      </div>
      {preview && problem === null ? <p className="m-0 text-[12px] text-ink-3">잘리지 않은 여백은 자동으로 잘라요.</p> : null}
    </div>
  );
}
