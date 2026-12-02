"use client";

import { useOptimistic, useState, useTransition } from "react";
import { changeEventStatus, saveAttendees, saveEventMemo, selectEventOption } from "@/app/(app)/events/actions";
import { buttonClass } from "@/components/ui/Button";
import { MemberPicker } from "@/components/ui/MemberPicker";
import { primaryEventAction, type EventStatus } from "@/lib/events";

const ACTION: Record<EventStatus, string> = { pending: "검토 전으로", going: "갈게요", registered: "신청 완료로 표시", attended: "다녀왔어요", skipped: "안 갈래요" };
const SKIP_REASONS = ["일정이 맞지 않아요", "우리와 맞지 않아요", "거리가 멀어요", "참가 대상이 아니에요"];

function ErrorText({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="m-0 text-[12px] text-urgent-text">
      {message}
    </p>
  ) : null;
}

/** next = 지금 바꿀 수 있는 상태. 앞 단계 하나(끝난 행사는 "다녀왔어요")를 주요 버튼으로, 안 감은 이유를 받는다 */
export function EventStatusActions({ eventId, status, next, ended }: { eventId: string; status: EventStatus; next: EventStatus[]; ended: boolean }) {
  const [skipping, setSkipping] = useState(false);
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const change = (to: EventStatus) =>
    start(async () => {
      const r = await changeEventStatus(eventId, to, to === "skipped" ? reason : undefined);
      setMsg(r.ok ? null : r.message);
      if (r.ok) {
        setSkipping(false);
        setReason("");
      }
    });

  const primary = primaryEventAction(status, next, ended);
  const label = (s: EventStatus) => (s === "going" && status !== "pending" ? "갈 예정으로 바꾸기" : ended && s === "skipped" ? "못 갔어요" : ACTION[s]);

  if (skipping) {
    return (
      <form
        className="flex flex-col gap-3"
        onSubmit={(ev) => {
          ev.preventDefault();
          change("skipped");
        }}
      >
        <div className="flex flex-wrap gap-2" role="group" aria-label="자주 쓰는 이유">
          {SKIP_REASONS.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={reason === r}
              onClick={() => setReason(r)}
              className={`h-9 rounded-full px-3 text-[13px] font-semibold ${reason === r ? "bg-accent-soft text-accent" : "bg-surface-subtle text-ink-2 hover:bg-surface-sunken"}`}
            >
              {r}
            </button>
          ))}
        </div>
        <label className="flex flex-col gap-2 text-[13px] font-semibold text-ink-2">
          {ended ? "못 간 이유" : "안 가는 이유"}
          <textarea
            required
            rows={2}
            maxLength={500}
            value={reason}
            onChange={(ev) => setReason(ev.target.value)}
            className="rounded-md border border-line-strong bg-surface px-3 py-2 text-[14px] font-normal outline-none focus:border-accent"
          />
        </label>
        <div className="flex gap-2">
          <button type="submit" disabled={pending || !reason.trim()} className={buttonClass("ink", "md", "flex-1")}>
            {pending ? "바꾸는 중" : "안 감으로 표시"}
          </button>
          <button type="button" onClick={() => setSkipping(false)} className={buttonClass("soft", "md")}>
            취소
          </button>
        </div>
        <ErrorText message={msg} />
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {primary ? (
        <button type="button" disabled={pending} onClick={() => change(primary)} className={buttonClass("primary", "lg", "w-full")}>
          {pending ? "바꾸는 중" : label(primary)}
        </button>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {next
          .filter((s) => s !== primary)
          .map((s) => (
            <button
              key={s}
              type="button"
              disabled={pending}
              onClick={() => (s === "skipped" ? setSkipping(true) : change(s))}
              className="h-9 rounded-full bg-surface-subtle px-4 text-[13px] font-semibold text-ink-2 hover:bg-surface-sunken disabled:opacity-45"
            >
              {label(s)}
            </button>
          ))}
      </div>
      <ErrorText message={msg} />
    </div>
  );
}

export function AttendeePicker({ eventId, users, selected }: { eventId: string; users: { id: string; name: string | null; email: string | null }[]; selected: string[] }) {
  return <MemberPicker users={users} selected={selected} save={(ids) => saveAttendees(eventId, ids)} label="참석자" addLabel="참석자 고르기" />;
}

/** 우리가 신청할 방식. 고르면 목록의 신청 마감도 이 방식을 기준으로 보여 준다 */
export function OptionCheckbox({ eventId, optionId, label, selected }: { eventId: string; optionId: string; label: string; selected: boolean }) {
  // 저장이 끝나면(실패해도) 서버 값으로 돌아간다
  const [on, setOn] = useOptimistic(selected);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toggle = (next: boolean) =>
    start(async () => {
      setOn(next);
      const r = await selectEventOption(eventId, optionId, next);
      setMsg(r.ok ? null : r.message);
    });
  return (
    <div className="flex flex-col gap-1">
      <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-ink-2">
        <input
          type="checkbox"
          checked={on}
          disabled={pending}
          aria-label={`${label}: 이 방식으로 참가`}
          onChange={(ev) => toggle(ev.target.checked)}
          className="size-4 accent-[var(--color-accent)]"
        />
        이 방식으로 참가
      </label>
      <ErrorText message={msg} />
    </div>
  );
}

export function EventMemo({ eventId, memo, placeholder }: { eventId: string; memo: string; placeholder: string }) {
  // 쓰는 중일 때만 초안을 들고, 아니면 서버 값을 보여 준다
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? memo;
  const [msg, setMsg] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(ev) => {
        ev.preventDefault();
        start(async () => {
          const r = await saveEventMemo(eventId, value);
          setMsg(r.ok ? null : r.message);
          setSaved(r.ok);
          if (r.ok) setDraft(null);
        });
      }}
    >
      <textarea
        aria-labelledby="memo"
        rows={4}
        maxLength={5000}
        value={value}
        onChange={(ev) => {
          setDraft(ev.target.value);
          setSaved(false);
        }}
        placeholder={placeholder}
        className="w-full rounded-md border border-line-strong bg-surface px-4 py-3 text-[14px] leading-[1.7] outline-none focus:border-accent"
      />
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending || value === memo} className={buttonClass("soft", "sm")}>
          {pending ? "저장하는 중" : "저장"}
        </button>
        <span role="status" className="text-[12px] text-ink-3">
          {saved && !pending ? "저장했어요" : ""}
        </span>
        <ErrorText message={msg} />
      </div>
    </form>
  );
}
