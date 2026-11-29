"use client";

import { useRef, useState, useTransition } from "react";
import { Upload } from "lucide-react";
import { beginFileUpload, changeFileRemoved, completeFileUpload, saveDraftCopy, saveFilePlace, type TrackingRef, type TrackingState } from "@/app/(app)/history/actions";
import { Field } from "@/components/form/fields";
import { ACCEPT, checkSubmissionFile, FILE_HELP } from "@/lib/submissionFiles";
import { FormDialog } from "./FormDialog";

export type Option = { id: string; label: string };
export type Places = { steps: Option[]; docs: Option[] };

const smallButton = "inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-[13px] font-semibold text-accent hover:bg-accent-soft disabled:opacity-45";
const selectClass = "h-11 w-full rounded-md border border-line-strong bg-surface px-4 text-[14px] outline-none focus:border-accent";

function Select({ label, name, empty, options, value = "", error }: { label: string; name: string; empty: string; options: Option[]; value?: string; error?: string }) {
  return (
    <Field label={label} name={name} error={error}>
      <select id={name} name={name} defaultValue={value} className={selectClass}>
        <option value="">{empty}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

function PlaceFields({ places, value, errors }: { places: Places; value?: { stepId: string; requiredDocId: string }; errors: Record<string, string> }) {
  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
      <Select label="언제 냈나요" name="stepId" empty="처음 제출할 때" options={places.steps} value={value?.stepId} error={errors.stepId} />
      {places.docs.length ? <Select label="제출 서류 목록에서" name="requiredDocId" empty="고르지 않음" options={places.docs} value={value?.requiredDocId} error={errors.requiredDocId} /> : null}
    </div>
  );
}

async function sha256(file: File): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** 다시 누르면 끝난 파일은 건너뛰고, 올리기만 된 파일은 마무리부터 한다 */
type Progress = { fileId: string; done: boolean };

async function uploadOne(applicationId: string, file: File, place: { stepId: string; requiredDocId: string }, replacesId: string | null, progress: Map<File, Progress>): Promise<TrackingState> {
  let p = progress.get(file);
  if (!p) {
    const target = await beginFileUpload(applicationId, { fileName: file.name, size: file.size, sha256: await sha256(file) });
    if (!target.ok) return target;
    const res = await fetch(target.url, { method: "PUT", headers: { ...target.headers, "content-type": "application/octet-stream" }, body: file });
    if (!res.ok) return { ok: false, message: "파일을 올리지 못했어요. 잠시 뒤 다시 해 주세요" };
    p = { fileId: target.fileId, done: false };
    progress.set(file, p);
  }
  const r = await completeFileUpload(p.fileId, place, replacesId);
  // 마무리를 거절하면 다음에는 처음부터 다시 올린다 (저장된 내용이 달랐을 수 있음)
  if (r.ok) p.done = true;
  else progress.delete(file);
  return r;
}

/** replaces가 있으면 그 파일을 다시 낸 파일로 바꾼다 (한 개만, 단계·서류는 이어받음) */
export function UploadDialog({ applicationId, places, replaces, className }: { applicationId: string; places: Places; replaces?: { id: string; fileName: string }; className?: string }) {
  const progress = useRef(new Map<File, Progress>());
  const [step, setStep] = useState("");

  async function upload(fd: FormData): Promise<TrackingState> {
    const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.name !== "");
    if (!files.length) return { ok: false, message: "파일을 골라 주세요" };
    for (const f of files) {
      const bad = checkSubmissionFile(f.name, f.size);
      if (bad) return { ok: false, message: `${f.name}: ${bad}` };
    }
    const place = { stepId: String(fd.get("stepId") ?? ""), requiredDocId: String(fd.get("requiredDocId") ?? "") };
    try {
      for (const [i, f] of files.entries()) {
        if (progress.current.get(f)?.done) continue;
        setStep(`${files.length}개 중 ${i + 1}번째 파일을 올리고 있어요`);
        let r: TrackingState;
        try {
          r = await uploadOne(applicationId, f, place, replaces?.id ?? null, progress.current);
        } catch {
          r = { ok: false, message: "연결이 끊겨 올리지 못했어요. 다시 눌러 주세요" };
        }
        if (!r.ok) {
          const saved = files.filter((x) => progress.current.get(x)?.done).length;
          return { ...r, message: `${f.name}: ${r.message ?? "올리지 못했어요"}${saved ? ` (앞의 ${saved}개는 저장했어요. 다시 누르면 나머지만 올려요)` : ""}` };
        }
      }
      progress.current.clear();
      return { ok: true };
    } finally {
      setStep("");
    }
  }

  return (
    <FormDialog
      trigger={
        replaces ? (
          "다시 낸 파일"
        ) : (
          <>
            <Upload size={14} strokeWidth={2.2} aria-hidden="true" />
            파일 올리기
          </>
        )
      }
      triggerLabel={replaces ? `${replaces.fileName}: 다시 낸 파일 올리기` : undefined}
      triggerClass={className ?? smallButton}
      title={replaces ? "다시 낸 파일 올리기" : "제출한 파일 올리기"}
      description={replaces ? `${replaces.fileName}은(는) 이전 파일로 남아요.` : "실제로 낸 파일을 올려 주세요."}
      action={upload}
      submitLabel="올리기"
    >
      {(errors) => (
        <>
          <Field label="파일" name="files" help={FILE_HELP}>
            <input
              id="files"
              name="files"
              type="file"
              required
              multiple={!replaces}
              accept={ACCEPT}
              className="w-full min-w-0 rounded-md border border-line-strong bg-surface p-2 text-[14px] file:mr-3 file:h-9 file:cursor-pointer file:rounded-full file:border-0 file:bg-accent-soft file:px-4 file:text-[13px] file:font-semibold file:text-accent"
            />
          </Field>
          {replaces ? null : <PlaceFields places={places} errors={errors} />}
          <p className="m-0 rounded-md bg-surface-subtle px-4 py-3 text-[13px] leading-[1.6] text-ink-2">신분증이나 주민등록번호가 든 파일은 올리지 마세요. 올린 파일은 목록에서 빼도 저장소에 남아요.</p>
          <p role="status" className="m-0 text-[13px] text-ink-2 empty:hidden">
            {step}
          </p>
        </>
      )}
    </FormDialog>
  );
}

export function FilePlaceDialog({ target, file, places }: { target: TrackingRef; file: { id: string; fileName: string; stepId: string; requiredDocId: string }; places: Places }) {
  return (
    <FormDialog
      trigger="고치기"
      triggerLabel={`${file.fileName} 정보 고치기`}
      triggerClass={smallButton}
      title="파일 정보"
      description={file.fileName}
      action={saveFilePlace.bind(null, target, file.id)}
      submitLabel="저장하기"
    >
      {(errors) => <PlaceFields places={places} value={file} errors={errors} />}
    </FormDialog>
  );
}

export function RemoveFileDialog({ target, file, hasPrevious }: { target: TrackingRef; file: { id: string; fileName: string }; hasPrevious: boolean }) {
  return (
    <FormDialog
      trigger="빼기"
      triggerLabel={`${file.fileName} 목록에서 빼기`}
      triggerClass={smallButton}
      title="목록에서 뺄까요?"
      description={`${file.fileName}${hasPrevious ? " · 바로 앞의 이전 파일이 다시 지금 파일이 돼요." : ""}`}
      action={() => changeFileRemoved(target, file.id, true)}
      submitLabel="목록에서 빼기"
      tone="ink"
    >
      {() => <p className="m-0 text-[14px] leading-[1.7]">목록에서만 빠지고 저장된 파일은 지워지지 않아요. 아래 “뺀 파일”에서 다시 넣을 수 있어요.</p>}
    </FormDialog>
  );
}

export function RestoreFileButton({ target, file }: { target: TrackingRef; file: { id: string; fileName: string } }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button
        type="button"
        disabled={pending}
        aria-label={`${file.fileName} 다시 넣기`}
        className={smallButton}
        onClick={() =>
          start(async () => {
            const r = await changeFileRemoved(target, file.id, false);
            setMsg(r.ok ? null : (r.message ?? "저장하지 못했어요"));
          })
        }
      >
        다시 넣기
      </button>
      {msg ? (
        <p role="alert" className="m-0 w-full text-[12px] text-urgent-text">
          {msg}
        </p>
      ) : null}
    </>
  );
}

export function DraftCopyDialog({ applicationId, drafts }: { applicationId: string; drafts: Option[] }) {
  return (
    <FormDialog
      trigger="초안 사본 보관"
      triggerClass={smallButton}
      title="초안 사본 보관"
      description="지금 초안 내용을 파일로 남겨요. 나중에 초안을 고쳐도 사본은 바뀌지 않아요. 실제로 낸 파일로 세지는 않아요."
      action={saveDraftCopy.bind(null, applicationId)}
      submitLabel="보관하기"
    >
      {() => (
        <Field label="초안" name="draftId">
          <select id="draftId" name="draftId" className={selectClass}>
            {drafts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </Field>
      )}
    </FormDialog>
  );
}
