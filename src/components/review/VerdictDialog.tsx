"use client";

import { useState } from "react";
import { sendDecline, sendVerdict } from "@/app/(app)/applications/review-actions";
import { Field, TextArea } from "@/components/form/fields";
import { OpenFormDialog } from "@/components/tracking/FormDialog";
import { VERDICT_LABEL, type ReviewVerdict } from "@/lib/review";
import { UnsavedNotice, useHasUnsaved } from "./Unsaved";

export type VerdictMode = ReviewVerdict | "decline" | "edit";

const TEXT: Record<VerdictMode, { title: string; description: string; submit: string; label: string; placeholder: string }> = {
  approved: { title: "승인하기", description: "지금 화면에 보이는 내용을 승인해요.", submit: "승인", label: "총평 (선택)", placeholder: "예: 확인했어요. 이대로 내도 좋아요" },
  changes: { title: "수정 요청하기", description: "무엇을 고치면 되는지 총평이나 코멘트로 남겨 주세요.", submit: "수정 요청", label: "총평", placeholder: "예: 연락처를 채우고 2번 항목에 근거를 넣어 주세요" },
  decline: { title: "리뷰 거절하기", description: "리뷰하기 어려우면 이유를 남겨 주세요. 담당자에게 알려요.", submit: "거절", label: "거절하는 이유", placeholder: "예: 이번 주는 다른 공고 마감이라 어려워요" },
  edit: { title: "리뷰 결과 바꾸기", description: "지금 화면에 보이는 내용으로 결과를 다시 보내요.", submit: "결과 바꾸기", label: "총평", placeholder: "바꾼 이유나 총평" },
};

/** 리뷰 결과·거절 창. note는 창을 닫았다 다시 열어도 남도록 바깥에서 들고 있는다 */
export function VerdictDialog({
  mode,
  requestId,
  seen,
  current = "approved",
  comments,
  note,
  onNote,
  onClose,
}: {
  mode: VerdictMode;
  requestId: string;
  seen: string;
  current?: ReviewVerdict;
  /** 이번 차수에 내가 남긴 열린 코멘트 수 */
  comments: number;
  note: string;
  onNote: (v: string) => void;
  onClose: () => void;
}) {
  // 창을 연 뒤 화면이 새로 그려져도, 실제로 보고 연 내용으로만 보낸다
  const [opened] = useState(seen);
  const [verdict, setVerdict] = useState<ReviewVerdict>(mode === "edit" ? current : mode === "decline" ? "approved" : mode);
  const unsaved = useHasUnsaved();
  const t = TEXT[mode];
  const decline = mode === "decline";
  const blocked = !decline && unsaved;

  return (
    <OpenFormDialog
      title={t.title}
      description={t.description}
      action={async (fd) => {
        const r = decline ? await sendDecline(requestId, fd) : await sendVerdict(requestId, verdict, opened, fd);
        if (r.ok) onNote("");
        return r;
      }}
      submitLabel={t.submit}
      pendingLabel="보내는 중"
      disabled={blocked}
      onClose={onClose}
    >
      {() => (
        <>
          {decline ? null : <UnsavedNotice />}
          {mode === "edit" ? (
            <fieldset className="m-0 flex flex-wrap gap-2 border-0 p-0">
              <legend className="mb-2 text-[14px] font-semibold">결과</legend>
              {(["approved", "changes"] as const).map((v) => (
                <label
                  key={v}
                  className="flex h-10 cursor-pointer items-center rounded-full border border-line px-4 text-[14px] font-medium text-ink-2 has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:font-semibold has-[:checked]:text-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent"
                >
                  <input type="radio" name="verdict" value={v} checked={verdict === v} onChange={() => setVerdict(v)} className="sr-only" />
                  {VERDICT_LABEL[v]}
                </label>
              ))}
            </fieldset>
          ) : null}
          <Field label={t.label} name="summary">
            <TextArea
              name="summary"
              rows={4}
              maxLength={decline ? 1000 : 2000}
              required={decline || (verdict === "changes" && !comments)}
              value={note}
              onChange={(e) => onNote(e.target.value)}
              placeholder={t.placeholder}
            />
          </Field>
          {!decline && comments ? (
            <p className="m-0 text-[13px] leading-[1.6] text-ink-3">
              내가 남긴 열린 코멘트 {comments}개{verdict === "approved" ? "는 승인한 뒤에도 그대로 남아요." : "도 같이 확인하게 돼요. 총평은 비워도 돼요."}
            </p>
          ) : null}
        </>
      )}
    </OpenFormDialog>
  );
}
