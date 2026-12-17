"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { beginDocUpload, completeDocUpload } from "@/app/(app)/documents/actions";
import { checkDocFile } from "@/lib/signing";

async function sha256(file: File): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** PDF 올리기: 끌어다 놓거나 고르기 → 올린 뒤 바로 날인 화면으로 */
export function DocUpload({ compact = false }: { compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  function upload(file: File | undefined) {
    if (!file) return;
    setError(null);
    const bad = checkDocFile(file.name, file.size);
    if (bad) {
      setError(bad);
      return;
    }
    start(async () => {
      const target = await beginDocUpload({ fileName: file.name, size: file.size, sha256: await sha256(file) });
      if (!target.ok) {
        setError(target.message);
        return;
      }
      const res = await fetch(target.url, { method: "PUT", headers: { ...target.headers, "content-type": "application/octet-stream" }, body: file }).catch(() => null);
      if (!res?.ok) {
        setError("파일을 올리지 못했어요. 잠시 뒤 다시 해 주세요");
        return;
      }
      const done = await completeDocUpload(target.docId);
      if (!done.ok) {
        setError(done.message);
        return;
      }
      router.push(`/documents/${target.docId}`);
    });
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        upload(e.dataTransfer.files[0]);
      }}
      className={`flex flex-wrap items-center gap-4 rounded-xl border-[1.5px] border-dashed bg-surface ${compact ? "px-5 py-4" : "px-6 py-5"} ${over ? "border-accent bg-accent-soft" : "border-line-strong"}`}
    >
      <span className="flex size-11 flex-none items-center justify-center rounded-lg bg-accent-soft text-accent">
        <Upload size={20} strokeWidth={2} aria-hidden="true" />
      </span>
      <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-0.5">
        <span className="text-[15px] font-bold">{pending ? "올리는 중이에요…" : "PDF를 여기에 끌어다 놓아도 돼요"}</span>
        <span className="text-[13px] text-ink-3">한 파일 30MB까지 · HWP·DOCX는 한글·워드에서 PDF로 저장해서 올려 주세요</span>
        {error ? (
          <span role="alert" className="text-[13px] text-urgent-text">
            {error}
          </span>
        ) : null}
      </div>
      <label className={`inline-flex h-11 cursor-pointer items-center justify-center rounded-full bg-ink-button px-5 text-[14px] font-semibold text-white hover:bg-ink-button-hover ${pending ? "pointer-events-none opacity-45" : ""}`}>
        파일 고르기
        <input
          ref={input}
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          disabled={pending}
          onChange={(e) => {
            upload(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
    </div>
  );
}
