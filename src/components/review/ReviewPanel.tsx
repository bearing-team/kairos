"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Plus, X } from "lucide-react";
import { addReviewerAction, cancelReviewAction, setOwnerAction, type ReviewActionState } from "@/app/(app)/applications/review-actions";
import { Avatar } from "@/components/ui/Avatar";
import { OpenFormDialog } from "@/components/tracking/FormDialog";
import type { ReviewVerdict } from "@/lib/review";
import { VerdictDialog } from "./VerdictDialog";

type Person = { id: string; name: string | null; email: string | null };
const nameOf = (p: Person) => p.name ?? p.email ?? "구성원";

export type ReviewerRow = {
  requestId: string;
  person: Person;
  state: "open" | "approved" | "changes" | "declined" | "canceled" | "done";
  label: string;
  when: string | null;
  note: string | null;
};

const TONE: Record<ReviewerRow["state"], string> = {
  open: "text-accent",
  approved: "text-[var(--status-submitted-fg)]",
  changes: "text-[var(--status-review-fg)]",
  declined: "text-ink-3",
  canceled: "text-ink-3",
  done: "text-ink-3",
};

const ERR = "바꾸지 못했어요. 다시 해 주세요";

/** 담당자 (바로 저장) */
export function OwnerSelect({ applicationId, ownerId, members }: { applicationId: string; ownerId: string | null; members: Person[] }) {
  const [value, setValue] = useOptimistic(ownerId ?? "");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-1">
      <label className="flex items-center gap-3 text-[13px] font-semibold text-ink-2">
        담당자
        <select
          value={value}
          disabled={pending}
          onChange={(e) => {
            const next = e.target.value;
            start(async () => {
              setValue(next);
              const r = await setOwnerAction(applicationId, next).catch((): ReviewActionState => ({ ok: false, message: ERR }));
              setError(r.ok ? null : (r.message ?? ERR));
            });
          }}
          className="h-10 min-w-0 flex-1 rounded-md border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink outline-none focus:border-accent"
        >
          {value && members.some((m) => m.id === value) ? null : (
            <option value={value} disabled>
              {value ? "나간 구성원" : "정해 주세요"}
            </option>
          )}
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {nameOf(m)}
            </option>
          ))}
        </select>
      </label>
      {error ? (
        <p role="alert" className="m-0 text-[12px] text-urgent-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** 마지막 차수의 리뷰어별 결과. active면 지금 바꿀 수 있는 차수 */
export function ReviewPanel({
  applicationId,
  rows,
  meId,
  active,
  candidates,
  seen,
  myComments,
}: {
  applicationId: string;
  rows: ReviewerRow[];
  meId: string;
  active: boolean;
  /** 더할 수 있는 구성원. 더할 수 없는 단계면 빈 배열 */
  candidates: Person[];
  /** 화면에 보이는 내용의 해시 */
  seen: string;
  myComments: number;
}) {
  const [adding, setAdding] = useState(false);
  const [cancel, setCancel] = useState<{ id: string | null; who: string } | null>(null);
  const [edit, setEdit] = useState<{ id: string; verdict: ReviewVerdict } | null>(null);
  const [note, setNote] = useState("");
  const open = rows.filter((r) => r.state === "open");

  return (
    <div className="flex flex-col gap-3">
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {rows.map((r) => (
          <li key={r.requestId} className="flex items-start gap-2.5">
            <Avatar name={r.person.name} email={r.person.email} size={28} />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-x-2 text-[13px] leading-[28px]">
                <span className="font-semibold text-ink">{nameOf(r.person)}</span>
                <span className={`font-semibold ${TONE[r.state]}`}>{r.label}</span>
                {r.when ? <span className="text-[12px] text-ink-3">{r.when}</span> : null}
              </div>
              {r.note ? <p className="m-0 rounded-md bg-surface-subtle px-3 py-2 text-[13px] leading-[1.6] whitespace-pre-wrap text-ink-2">{r.note}</p> : null}
              {active && r.person.id === meId && (r.state === "approved" || r.state === "changes") ? (
                <button
                  type="button"
                  onClick={() => {
                    setNote(r.note ?? "");
                    setEdit({ id: r.requestId, verdict: r.state as ReviewVerdict });
                  }}
                  className="h-8 w-fit rounded-full bg-surface-subtle px-3 text-[12px] font-semibold text-ink-2 hover:bg-surface-sunken"
                >
                  결과 바꾸기
                </button>
              ) : null}
            </div>
            {active && r.state === "open" && r.person.id !== meId ? (
              <button
                type="button"
                aria-label={`${nameOf(r.person)}님을 리뷰어에서 빼기`}
                onClick={() => setCancel({ id: r.requestId, who: nameOf(r.person) })}
                className="flex size-8 flex-none items-center justify-center rounded-full text-ink-3 hover:bg-surface-subtle hover:text-ink"
              >
                <X size={15} strokeWidth={2.2} aria-hidden="true" />
              </button>
            ) : null}
          </li>
        ))}
      </ul>

      {active && (candidates.length || open.length) ? (
        <div className="flex flex-wrap gap-2">
          {candidates.length ? (
            <button type="button" onClick={() => setAdding(true)} className="inline-flex h-9 items-center gap-1 rounded-full bg-surface-subtle px-3 text-[13px] font-semibold text-ink-2 hover:bg-surface-sunken">
              <Plus size={14} strokeWidth={2.2} aria-hidden="true" />
              리뷰어 더하기
            </button>
          ) : null}
          {open.length && rows.some((r) => r.state !== "open" && r.state !== "canceled") ? (
            <button type="button" onClick={() => setCancel({ id: null, who: "" })} className="h-9 rounded-full px-3 text-[13px] font-semibold text-ink-2 hover:bg-surface-subtle">
              남은 리뷰 그만 받기
            </button>
          ) : null}
        </div>
      ) : null}

      {adding ? (
        <OpenFormDialog
          title="리뷰어 더하기"
          description="고른 사람에게 Slack으로 알려요."
          action={(fd) => addReviewerAction(applicationId, String(fd.get("toId") ?? ""))}
          submitLabel="리뷰어 더하기"
          pendingLabel="더하는 중"
          onClose={() => setAdding(false)}
        >
          {() => (
            <label className="flex flex-col gap-2 text-[14px] font-semibold">
              구성원
              <select name="toId" required defaultValue={candidates[0]?.id} className="h-11 rounded-md border border-line-strong bg-surface px-4 text-[14px] font-normal text-ink outline-none focus:border-accent">
                {candidates.map((m) => (
                  <option key={m.id} value={m.id}>
                    {nameOf(m)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </OpenFormDialog>
      ) : null}
      {cancel ? (
        <OpenFormDialog
          title={cancel.id ? `${cancel.who}님을 리뷰어에서 뺄까요?` : "남은 리뷰를 그만 받을까요?"}
          description={cancel.id ? "리뷰하지 않아도 된다고 Slack으로 알려요." : `답하지 않은 ${open.length}명의 리뷰를 취소하고, 지금까지 받은 결과로 다음 단계로 가요.`}
          action={() => cancelReviewAction(applicationId, cancel.id)}
          submitLabel={cancel.id ? "리뷰어에서 빼기" : "그만 받기"}
          pendingLabel="취소하는 중"
          tone="ink"
          onClose={() => setCancel(null)}
        />
      ) : null}
      {edit ? (
        <VerdictDialog
          mode="edit"
          requestId={edit.id}
          current={edit.verdict}
          seen={seen}
          comments={myComments}
          note={note}
          onNote={setNote}
          onClose={() => setEdit(null)}
        />
      ) : null}
    </div>
  );
}
