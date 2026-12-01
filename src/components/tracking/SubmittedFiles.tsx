import type { ReactNode } from "react";
import { FileText } from "lucide-react";
import type { TrackingRef } from "@/app/(app)/history/actions";
import { formatKstRelative } from "@/lib/format";
import { formatSize, groupFiles } from "@/lib/submissionFiles";
import type { TrackingDetail } from "@/server/tracking/store";
import { DraftCopyDialog, FilePlaceDialog, RemoveFileDialog, RestoreFileButton, UploadDialog, type Places } from "./FileControls";
import { memberName } from "./SubmissionFields";

type F = TrackingDetail["files"][number];

export function FileLine({ f, now, extra, children }: { f: F; now: Date; extra?: string | null; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <FileText size={18} strokeWidth={2} aria-hidden="true" className="flex-none text-ink-3" />
      <div className="flex min-w-0 flex-[1_1_220px] flex-col gap-0.5">
        <a href={`/api/submission-files/${f.id}`} className="w-fit max-w-full text-[14px] leading-[1.5] font-semibold break-all hover:text-accent">
          {f.fileName}
        </a>
        <span className="text-[12px] leading-[1.5] break-words text-ink-3">
          {[extra, formatSize(f.size), f.uploadedBy ? memberName(f.uploadedBy) : null, f.uploadedAt ? formatKstRelative(f.uploadedAt, now) : null].filter(Boolean).join(" · ")}
        </span>
      </div>
      {children ? <div className="flex flex-wrap justify-end">{children}</div> : null}
    </div>
  );
}

export const summary = "w-fit cursor-pointer text-[13px] font-semibold text-ink-2";
const block = "flex flex-col gap-4 border-b border-line px-6 py-5 last:border-b-0";

/** 제출한 서류: 낼 때마다의 파일(이전 파일 포함) → 체크리스트 → 초안 사본 → 뺀 파일 */
export function SubmittedFiles({ app, target, now }: { app: TrackingDetail; target: TrackingRef; now: Date }) {
  const { current, removed } = groupFiles(app.files.filter((f) => f.origin !== "result_notice"));
  const submitted = current.filter((c) => c.file.origin === "submitted");
  const copies = current.filter((c) => c.file.origin === "draft_copy");
  const docName = new Map(app.requiredDocs.map((d) => [d.id, d.name]));
  const places: Places = {
    steps: app.steps.map((s) => ({ id: s.id, label: s.label })),
    docs: app.requiredDocs.filter((d) => d.status !== "na").map((d) => ({ id: d.id, label: d.name })),
  };
  const readyDrafts = app.drafts.filter((d) => d.status === "ready").map((d) => ({ id: d.id, label: `초안 v${d.version}` }));
  const groups = [{ id: null as string | null, label: "처음 제출" }, ...places.steps]
    .map((g) => ({ ...g, files: submitted.filter((c) => c.file.stepId === g.id) }))
    .filter((g) => g.files.length);

  return (
    <section aria-labelledby="files" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="files" className="m-0 text-[20px] font-bold">
          제출한 서류
        </h2>
        <div className="flex flex-wrap">
          {readyDrafts.length ? <DraftCopyDialog applicationId={app.id} drafts={readyDrafts} /> : null}
          <UploadDialog applicationId={app.id} places={places} />
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        {groups.length ? null : <p className="m-0 border-b border-line px-6 py-5 text-[14px] leading-[1.7] text-ink-2 last:border-b-0">아직 보관한 파일이 없어요. 실제로 낸 파일을 올려 두면 나중에 그대로 다시 볼 수 있어요.</p>}
        {groups.map((g) => (
          <div key={g.id ?? "first"} className={block}>
            <h3 className="m-0 text-[13px] font-semibold text-ink-3">{g.label}</h3>
            {g.files.map(({ file: f, previous }) => (
              <div key={f.id} className="flex flex-col gap-2">
                <FileLine f={f} now={now} extra={f.requiredDocId ? docName.get(f.requiredDocId) : null}>
                  <UploadDialog applicationId={app.id} places={places} replaces={{ id: f.id, fileName: f.fileName }} />
                  <FilePlaceDialog target={target} file={{ id: f.id, fileName: f.fileName, stepId: f.stepId ?? "", requiredDocId: f.requiredDocId ?? "" }} places={places} />
                  <RemoveFileDialog target={target} file={{ id: f.id, fileName: f.fileName }} hasPrevious={previous.length > 0} />
                </FileLine>
                {previous.length ? (
                  <details className="ml-[30px]">
                    <summary className={summary}>이전 파일 {previous.length}개</summary>
                    <div className="mt-3 flex flex-col gap-3">
                      {previous.map((p) => (
                        <FileLine key={p.id} f={p} now={now}>
                          <RemoveFileDialog target={target} file={{ id: p.id, fileName: p.fileName }} hasPrevious={false} />
                        </FileLine>
                      ))}
                    </div>
                  </details>
                ) : null}
              </div>
            ))}
          </div>
        ))}

        {app.requiredDocs.length ? (
          <div className={block}>
            <h3 className="m-0 text-[13px] font-semibold text-ink-3">제출 서류 목록</h3>
            <dl className="m-0 grid grid-cols-1 gap-x-4 gap-y-2 text-[13px] leading-[1.6] sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              {app.requiredDocs.map((d) => {
                const names = submitted.filter((c) => c.file.requiredDocId === d.id).map((c) => c.file.fileName);
                return (
                  <div key={d.id} className="contents">
                    <dt className="font-semibold break-words">{d.name}</dt>
                    <dd className={`m-0 -mt-2 break-all sm:mt-0 ${names.length ? "text-ink-2" : "text-ink-3"}`}>{names.length ? names.join(", ") : d.status === "na" ? "해당 없음" : "보관한 파일 없음"}</dd>
                  </div>
                );
              })}
            </dl>
          </div>
        ) : null}

        {copies.length ? (
          <div className={block}>
            <h3 className="m-0 text-[13px] font-semibold text-ink-3">초안 사본 (제출본 아님)</h3>
            {copies.map(({ file: f }) => (
              <FileLine key={f.id} f={f} now={now} extra={f.draft ? `초안 v${f.draft.version}` : null}>
                <RemoveFileDialog target={target} file={{ id: f.id, fileName: f.fileName }} hasPrevious={false} />
              </FileLine>
            ))}
          </div>
        ) : null}

        {removed.length ? (
          <details className="border-t border-line px-6 py-4 first:border-t-0">
            <summary className={summary}>뺀 파일 {removed.length}개</summary>
            <div className="mt-3 flex flex-col gap-3">
              {removed.map((f) => (
                <FileLine key={f.id} f={f} now={now} extra={f.origin === "draft_copy" ? "초안 사본" : null}>
                  <RestoreFileButton target={target} file={{ id: f.id, fileName: f.fileName }} />
                </FileLine>
              ))}
            </div>
          </details>
        ) : null}
      </div>
    </section>
  );
}
