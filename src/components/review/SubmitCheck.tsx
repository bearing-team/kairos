"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CircleCheck } from "lucide-react";
import { loadSubmitCheck, type SubmitCheckData } from "@/app/(app)/applications/review-actions";
import { moveCard } from "@/app/(app)/applications/actions";
import { DiffView } from "@/components/draft/DiffView";
import { Field, TextInput } from "@/components/form/fields";
import { OpenFormDialog } from "@/components/tracking/FormDialog";
import { PHASE_LABEL } from "@/lib/review";
import type { ApplicationStatus } from "@/lib/status";

const REASONS = ["마감이 급해요", "간단한 서식이에요"];

/** 창을 열 때 한 번 읽는다. undefined는 읽는 중, null은 못 읽음 */
export function useSubmitCheck(applicationId: string) {
  const [data, setData] = useState<SubmitCheckData | null | undefined>(undefined);
  useEffect(() => {
    let on = true;
    loadSubmitCheck(applicationId).then(
      (d) => on && setData(d),
      () => on && setData(null),
    );
    return () => {
      on = false;
    };
  }, [applicationId]);
  return data;
}

function reviewLine(d: SubmitCheckData): string {
  if (d.status === "applying") return "신청 사이트에서 직접 쓴 지원이에요";
  if (d.status !== "review" || d.round === null) return "리뷰를 받지 않았어요";
  const answers = [d.approved ? `승인 ${d.approved}명` : "", d.changes ? `수정 요청 ${d.changes}명` : "", d.pending ? `답하지 않음 ${d.pending}명` : ""].filter(Boolean).join(" · ");
  const line = `${d.round}차 리뷰${answers ? ` · ${answers}` : ""}`;
  return d.needsReason ? `${line} · ${PHASE_LABEL[d.phase]}` : line;
}

/** 제출 전 확인 (제출 기록 창과 보드 사유 창의 맨 위). 사유가 필요하면 reason을 받는다 */
export function SubmitCheck({ data }: { data: SubmitCheckData | null | undefined }) {
  const [reason, setReason] = useState("");
  if (data === undefined) {
    return (
      <p role="status" className="m-0 rounded-lg bg-surface-subtle px-4 py-3 text-[13px] text-ink-3">
        제출 전에 확인할 것을 불러오는 중이에요
      </p>
    );
  }
  if (data === null) {
    return (
      <p role="alert" className="m-0 text-[13px] text-urgent-text">
        제출 전에 확인할 것을 불러오지 못했어요. 창을 닫고 다시 열어 주세요.
      </p>
    );
  }
  const left = [
    data.openComments ? `열린 코멘트 ${data.openComments}개` : "",
    data.empty ? `빈 칸 ${data.empty}` : "",
    data.checks ? `확인 필요 ${data.checks}곳` : "",
    data.docsMissing ? `${data.status === "applying" ? "준비 안 된 것" : "준비 안 된 서류"} ${data.docsMissing}개` : "",
  ].filter(Boolean);
  const changed = data.changed;
  const titles = changed.map((c) => c.title);
  const lines = [
    { ok: !data.needsReason, text: reviewLine(data) },
    ...(changed.length ? [{ ok: false, text: `승인 뒤 바뀐 곳: ${titles.slice(0, 5).join(", ")}${changed.length > 5 ? ` 외 ${changed.length - 5}곳` : ""}` }] : []),
    { ok: !left.length, text: left.length ? left.join(" · ") : data.status === "applying" ? "준비할 것이 모두 준비됐어요" : "빈 칸·코멘트·서류에 남은 일이 없어요" },
  ];
  return (
    <section aria-labelledby="submit-check" className="flex flex-col gap-3 rounded-lg bg-surface-subtle p-4">
      <h3 id="submit-check" className="m-0 text-[14px] font-bold">
        제출 전 확인
      </h3>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[13px] leading-[1.6] text-ink-2">
        {lines.map((l) => (
          <li key={l.text} className="flex items-start gap-2">
            {l.ok ? (
              <CircleCheck size={16} strokeWidth={2.2} aria-hidden="true" className="mt-0.5 flex-none text-[var(--status-submitted-fg)]" />
            ) : (
              <AlertCircle size={16} strokeWidth={2.2} aria-hidden="true" className="mt-0.5 flex-none text-check-fg" />
            )}
            <span>
              <span className="sr-only">{l.ok ? "확인됨: " : "확인할 것: "}</span>
              {l.text}
            </span>
          </li>
        ))}
      </ul>
      {changed.length ? (
        <details className="text-[13px]">
          <summary className="cursor-pointer font-semibold text-accent">바뀐 곳 보기</summary>
          <div className="mt-3 flex flex-col gap-3">
            {changed.map((c) => (
              <div key={c.id} className="flex flex-col gap-1.5 rounded-lg bg-surface p-3">
                <span className="font-semibold text-ink">{c.title}</span>
                <DiffView before={c.before} after={c.after} label={`${c.title} 바뀐 내용`} />
              </div>
            ))}
          </div>
        </details>
      ) : null}
      {data.needsReason ? (
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <Field label="승인 없이 제출하는 이유" name="reason" help="지원 기록에 남아요">
            <TextInput name="reason" required maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="한 줄로 적어 주세요" />
          </Field>
          <div className="flex flex-wrap gap-2">
            {REASONS.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={reason === r}
                onClick={() => setReason(r)}
                className={`h-9 rounded-full px-3.5 text-[13px] font-semibold ${reason === r ? "bg-accent-soft text-accent" : "bg-surface text-ink-2 hover:bg-surface-sunken"}`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}

/** 보드에서 승인 없이 제출 완료로 옮길 때. 제출 정보는 옮긴 뒤 지원 현황에서 채운다 */
export function SubmitReasonDialog({ applicationId, from, onDone, onClose }: { applicationId: string; from: ApplicationStatus; onDone: () => void; onClose: () => void }) {
  const data = useSubmitCheck(applicationId);
  return (
    <OpenFormDialog
      title="제출 완료로 옮기기"
      description="아직 승인이 끝나지 않았어요. 그래도 제출했다면 이유를 남겨 주세요."
      action={async (fd) => {
        const r = await moveCard(applicationId, from, "submitted", String(fd.get("reason") ?? ""));
        if (r?.ok) onDone();
        return r ?? { ok: false, message: "옮기지 못했어요" };
      }}
      submitLabel="제출 완료로 옮기기"
      pendingLabel="옮기는 중"
      disabled={!data}
      onClose={onClose}
    >
      {() => <SubmitCheck data={data} />}
    </OpenFormDialog>
  );
}
