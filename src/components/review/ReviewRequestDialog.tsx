"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { loadReviewDialog, sendReviewRequest } from "@/app/(app)/applications/review-actions";
import { Field, TextArea, TextInput } from "@/components/form/fields";
import { OpenFormDialog } from "@/components/tracking/FormDialog";
import type { ReviewDialogData } from "@/server/reviews";
import { UnsavedNotice, useHasUnsaved } from "./Unsaved";

const md = (ymd: string) => `${Number(ymd.slice(5, 7))}.${ymd.slice(8, 10)}`;

/** 리뷰 요청 창. 초안 화면·공고 상세·보드가 같이 쓴다. 열 때마다 지금 값을 새로 읽는다 */
export function ReviewRequestDialog({ applicationId, onDone, onClose }: { applicationId: string; onDone?: () => void; onClose: () => void }) {
  const [data, setData] = useState<ReviewDialogData | null | undefined>(undefined);
  const unsaved = useHasUnsaved();
  useEffect(() => {
    let on = true;
    loadReviewDialog(applicationId).then(
      (d) => on && setData(d),
      () => on && setData(null),
    );
    return () => {
      on = false;
    };
  }, [applicationId]);

  return (
    <OpenFormDialog
      title={data && data.round > 1 ? `${data.round}차 리뷰 요청하기` : "리뷰 요청하기"}
      description="리뷰어가 모두 답하고, 승인이 있고 수정 요청이 없으면 제출할 수 있어요."
      action={async (fd) => {
        const r = await sendReviewRequest(applicationId, fd);
        if (r.ok) onDone?.();
        return r;
      }}
      submitLabel="리뷰 요청"
      pendingLabel="요청하는 중"
      disabled={!data?.members.length || unsaved}
      onClose={onClose}
    >
      {() =>
        data === undefined ? (
          <p role="status" className="m-0 text-[14px] text-ink-3">
            불러오는 중이에요
          </p>
        ) : data === null ? (
          <p role="alert" className="m-0 text-[14px] text-urgent-text">
            불러오지 못했어요. 창을 닫고 다시 열어 주세요.
          </p>
        ) : (
          <Fields data={data} />
        )
      }
    </OpenFormDialog>
  );
}

function Fields({ data }: { data: ReviewDialogData }) {
  const [picked, setPicked] = useState(() => data.members.filter((m) => m.selected).map((m) => m.id));
  const [due, setDue] = useState(data.due);
  const noSlack = data.members.filter((m) => m.noSlack && picked.includes(m.id)).map((m) => `${m.name}님`);
  const c = data.counts;
  const left = [
    c.empty ? `빈 칸 ${c.empty}` : "",
    c.checks ? `확인 필요 ${c.checks}곳` : "",
    c.openComments ? `열린 코멘트 ${c.openComments}개` : "",
    c.openRequests ? `도움 요청 ${c.openRequests}개` : "",
    c.docsMissing ? `제출 서류 ${c.docsTotal - c.docsMissing}/${c.docsTotal}` : "",
  ].filter(Boolean);

  if (!data.members.length) return <p className="m-0 text-[14px] leading-[1.6] text-ink-2">리뷰어로 고를 수 있는 구성원이 없어요. 나와 담당자는 리뷰어가 될 수 없어요.</p>;

  return (
    <>
      <UnsavedNotice />
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-2 text-[14px] font-semibold text-ink">리뷰어</legend>
        <div className="flex flex-wrap gap-2">
          {data.members.map((m) => (
            <label
              key={m.id}
              className="group relative flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-[14px] font-medium text-ink-2 has-[:checked]:border-transparent has-[:checked]:bg-accent-soft has-[:checked]:font-semibold has-[:checked]:text-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent"
            >
              <input
                type="checkbox"
                name="reviewerIds"
                value={m.id}
                checked={picked.includes(m.id)}
                onChange={(e) => setPicked((cur) => (e.target.checked ? [...cur, m.id] : cur.filter((id) => id !== m.id)))}
                className="sr-only"
              />
              <Check size={14} strokeWidth={2.6} aria-hidden="true" className="hidden group-has-[:checked]:block" />
              {m.name}
            </label>
          ))}
        </div>
        {noSlack.length ? <p className="m-0 text-[13px] leading-[1.6] text-ink-3">{noSlack.join(", ")}은 Slack 멤버 ID가 없어 멘션 없이 이름만 표시돼요.</p> : null}
      </fieldset>
      <Field label="기한 (선택)" name="due" help={data.deadline ? `공고 마감 ${md(data.deadline)}` : undefined}>
        <TextInput name="due" type="date" min={data.today} value={due} onChange={(e) => setDue(e.target.value)} />
      </Field>
      {due && data.deadline && due > data.deadline ? (
        <p role="status" className="m-0 -mt-2 text-[13px] font-semibold text-urgent-text">
          기한이 공고 마감보다 늦어요
        </p>
      ) : null}
      <Field label="메시지 (선택)" name="message">
        <TextArea name="message" rows={3} maxLength={2000} placeholder="예: 소속과 연락처가 맞는지 봐 주세요" />
      </Field>
      {left.length ? (
        <div className="flex flex-col gap-1 rounded-lg bg-surface-subtle px-4 py-3 text-[13px] leading-[1.6] text-ink-2">
          <span className="font-semibold">남은 일 · 이대로도 요청할 수 있어요</span>
          <span>{left.join(" · ")}</span>
        </div>
      ) : null}
    </>
  );
}

export function ReviewRequestButton({ applicationId, label, className }: { applicationId: string; label: string; className: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {label}
      </button>
      {open ? <ReviewRequestDialog applicationId={applicationId} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
