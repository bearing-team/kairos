import type { TrackingRef } from "@/app/(app)/history/actions";
import type { TrackingDetail } from "@/server/tracking/store";
import { FilePlaceDialog, RemoveFileDialog, RestoreFileButton, UploadDialog, type Places } from "./FileControls";
import { NoticePreview } from "./NoticePreview";
import { FileLine, summary } from "./SubmittedFiles";

/** 결과 안내문: 기관에서 받은 서류·발표·최종 결과 안내. 단계 순서대로, 최종 결과는 마지막 */
export function ResultNotices({ app, target, now }: { app: TrackingDetail; target: TrackingRef; now: Date }) {
  const notices = app.files.filter((f) => f.origin === "result_notice");
  const live = notices.filter((f) => !f.removedAt);
  const removed = notices.filter((f) => f.removedAt);
  const places: Places = { steps: app.steps.map((s) => ({ id: s.id, label: s.label })), docs: [] };
  const groups = [...places.steps, { id: null, label: "최종 결과" }]
    .map((g) => ({ ...g, files: live.filter((f) => f.stepId === g.id) }))
    .filter((g) => g.files.length);

  return (
    <section aria-labelledby="notices" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="notices" className="m-0 text-[20px] font-bold">
          결과 안내문
        </h2>
        <UploadDialog applicationId={app.id} origin="result_notice" places={places} />
      </div>
      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        {groups.length ? null : (
          <p className="m-0 border-b border-line px-6 py-5 text-[14px] leading-[1.7] text-ink-2 last:border-b-0">아직 보관한 안내문이 없어요. 기관에서 받은 결과 화면을 캡처하거나 파일로 올려 두세요.</p>
        )}
        {groups.map((g) => (
          <div key={g.id ?? "final"} className="flex flex-col gap-4 border-b border-line px-6 py-5 last:border-b-0">
            <h3 className="m-0 text-[13px] font-semibold text-ink-3">{g.label}</h3>
            {g.files.map((f) => (
              <div key={f.id} className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <NoticePreview file={f} className="h-40 w-full flex-none rounded-md border border-line sm:h-24 sm:w-36" />
                <div className="min-w-0 flex-1">
                  <FileLine f={f} now={now}>
                    <FilePlaceDialog target={target} origin="result_notice" file={{ id: f.id, fileName: f.fileName, stepId: f.stepId ?? "", requiredDocId: "" }} places={places} />
                    <RemoveFileDialog target={target} file={{ id: f.id, fileName: f.fileName }} hasPrevious={false} />
                  </FileLine>
                </div>
              </div>
            ))}
          </div>
        ))}
        {removed.length ? (
          <details className="border-t border-line px-6 py-4 first:border-t-0">
            <summary className={summary}>뺀 파일 {removed.length}개</summary>
            <div className="mt-3 flex flex-col gap-3">
              {removed.map((f) => (
                <FileLine key={f.id} f={f} now={now}>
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
