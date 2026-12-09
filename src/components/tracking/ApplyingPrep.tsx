"use client";

import { useActionState, useOptimistic, useRef, useState, useTransition } from "react";
import { Check, RotateCcw, X } from "lucide-react";
import { addPrep, assignPrep, dropPrep, markPrep, type TrackingState } from "@/app/(app)/history/actions";
import { submitWith } from "@/components/form/useFormAction";
import { buttonClass } from "@/components/ui/Button";
import { prepProgress } from "@/lib/applying";
import { memberName, type Member } from "./SubmissionFields";

export type PrepItem = {
  id: string;
  name: string;
  note: string | null;
  status: "ready" | "missing" | "na";
  assigneeId: string | null;
  readyLine: string | null;
};

/**
 * 지원 중 "준비할 것" 체크리스트. 누르면 바로 저장하고(실패하면 서버 값으로 돌아감), 진행률은 해당 없음을 빼고 센다.
 * 항목은 사람이 넣는다. 공고에서 읽은 제출 서류가 있으면 그 목록으로 시작한다
 */
export function ApplyingPrep({ applicationId, items, members }: { applicationId: string; items: PrepItem[]; members: Member[] }) {
  const [list, setList] = useOptimistic(items);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const [addState, add, adding] = useActionState<TrackingState | null, FormData>(async (_prev, fd) => {
    const r = await addPrep(applicationId, fd);
    if (r.ok) {
      setName("");
      input.current?.focus();
    }
    return r;
  }, null);

  const run = (optimistic: PrepItem[], call: () => Promise<TrackingState>) =>
    start(async () => {
      setMsg(null);
      setList(optimistic);
      const r = await call();
      if (!r.ok) setMsg(r.message ?? "저장하지 못했어요");
    });

  const active = list.filter((d) => d.status !== "na");
  const skipped = list.filter((d) => d.status === "na");
  const p = prepProgress(list);

  return (
    <section aria-labelledby="prep" className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="prep" className="m-0 text-[20px] font-bold">
          준비할 것
        </h2>
        {p.total ? (
          <span className="text-[13px] font-semibold text-ink-3">
            {p.total}개 중 {p.ready}개 준비됨
          </span>
        ) : null}
      </div>
      {p.total ? (
        <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-track">
          <div
            className="h-full rounded-full transition-[width] duration-[200ms]"
            style={{
              width: `${(p.ready / p.total) * 100}%`,
              background: "var(--status-applying-dot)",
            }}
          />
        </div>
      ) : (
        <p className="m-0 text-[14px] leading-[1.6] text-ink-3">공고문에서 낼 서류와 신청 사이트에서 할 일을 적어 두면 진행률이 보여요.</p>
      )}

      {active.length ? (
        <ul className={`m-0 flex list-none flex-col p-0 ${pending ? "opacity-80" : ""}`}>
          {active.map((d) => {
            const ready = d.status === "ready";
            return (
              <li key={d.id} className="group flex flex-wrap items-start gap-x-3 gap-y-2 border-b border-line py-3 last:border-b-0">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={ready}
                  aria-label={`${d.name} 준비됨`}
                  onClick={() =>
                    run(
                      list.map((x) =>
                        x.id === d.id
                          ? {
                              ...x,
                              status: ready ? "missing" : "ready",
                              readyLine: null,
                            }
                          : x,
                      ),
                      () => markPrep(d.id, !ready),
                    )
                  }
                  className={`mt-0.5 flex size-6 flex-none items-center justify-center rounded-md border-2 transition-colors duration-[120ms] ${ready ? "border-ready bg-ready text-white" : "border-ink-disabled bg-surface hover:border-ink-3"}`}
                >
                  {ready ? <Check size={15} strokeWidth={3} aria-hidden="true" /> : null}
                </button>
                <div className="flex min-w-0 flex-1 basis-[180px] flex-col">
                  <span className={`text-[15px] leading-[1.5] font-semibold break-words ${ready ? "text-ink-3 line-through decoration-ink-disabled" : "text-ink"}`}>{d.name}</span>
                  {d.note ? <span className="text-[13px] leading-[1.5] text-ink-3">{d.note}</span> : null}
                  {ready && d.readyLine ? <span className="text-[12px] leading-[1.5] text-ink-3">{d.readyLine}</span> : null}
                </div>
                <div className="flex flex-none items-center gap-1">
                  <label className="sr-only" htmlFor={`assignee-${d.id}`}>
                    {d.name} 담당
                  </label>
                  <select
                    id={`assignee-${d.id}`}
                    value={d.assigneeId ?? ""}
                    onChange={(e) => {
                      const v = e.target.value;
                      run(
                        list.map((x) => (x.id === d.id ? { ...x, assigneeId: v || null } : x)),
                        () => assignPrep(d.id, v),
                      );
                    }}
                    className="h-8 max-w-[140px] rounded-full border-0 bg-surface-subtle px-3 text-[12px] font-semibold text-ink-2 outline-none hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <option value="">담당 없음</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {memberName(m)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      run(
                        list.filter((x) => x.id !== d.id),
                        () => dropPrep(d.id),
                      )
                    }
                    aria-label={`${d.name} 빼기`}
                    title="빼기"
                    className="flex size-8 items-center justify-center rounded-full text-ink-disabled hover:bg-surface-subtle hover:text-ink-2"
                  >
                    <X size={15} strokeWidth={2.2} aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      <form action={add} onSubmit={submitWith(add)} className="flex gap-2">
        <label htmlFor="prep-name" className="sr-only">
          준비할 것 추가
        </label>
        <input
          ref={input}
          id="prep-name"
          name="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={200}
          placeholder="준비할 것 추가 (예: 사업계획서, 발표 자료, 가점 서류)"
          className="h-11 min-w-0 flex-1 rounded-full border border-line-strong bg-surface px-4 text-[14px] outline-none focus:border-accent"
        />
        <button type="submit" disabled={adding || !name.trim()} className={buttonClass("soft", "md", "flex-none")}>
          {adding ? "넣는 중" : "추가"}
        </button>
      </form>
      {(addState && !addState.ok) || msg ? (
        <p role="alert" className="m-0 text-[13px] text-urgent-text">
          {msg ?? addState?.message}
        </p>
      ) : null}

      {skipped.length ? (
        <details className="text-[13px]">
          <summary className="cursor-pointer font-semibold text-ink-3">해당 없음 {skipped.length}개</summary>
          <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0">
            {skipped.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2 py-1 text-ink-3">
                <span className="min-w-0 break-words line-through">{d.name}</span>
                <button
                  type="button"
                  onClick={() =>
                    run(
                      list.map((x) => (x.id === d.id ? { ...x, status: "missing" } : x)),
                      () => dropPrep(d.id, true),
                    )
                  }
                  className="inline-flex h-8 flex-none items-center gap-1 rounded-full px-3 font-semibold text-accent hover:bg-accent-soft"
                >
                  <RotateCcw size={13} strokeWidth={2.2} aria-hidden="true" />
                  되살리기
                </button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
