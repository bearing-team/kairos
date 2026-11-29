"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ExternalLink, ListChecks } from "lucide-react";
import { findListedEvents, importListedEvent, type FindEventsState, type ImportEventResult, type ListedEvent } from "@/app/(app)/events/actions";
import { Field, TextInput } from "@/components/form/fields";
import { submitWith } from "@/components/form/useFormAction";
import { buttonClass } from "@/components/ui/Button";
import { eventDateLabel } from "@/lib/events";

/** 행사 모음: 목록 주소 → 후보 → 고른 것만 상세를 읽어 저장 */
export function ImportEvents() {
  const [state, action, reading] = useActionState<FindEventsState, FormData>(findListedEvents, null);
  return (
    <div className="flex flex-col gap-5">
      <form action={action} onSubmit={submitWith(action)} className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-6 md:p-8">
        <Field label="행사 목록 주소" name="listUrl" help="여러 행사가 한눈에 보이는 페이지 주소예요 (예: 루마 도시별 행사, 코엑스 일정). 지금 페이지에 보이는 행사만 찾아요">
          <TextInput name="listUrl" type="url" placeholder="https://" />
        </Field>
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" disabled={reading} className={buttonClass(state?.ok ? "soft" : "primary", "md", "w-full md:w-auto")}>
            <ListChecks size={16} strokeWidth={2.2} aria-hidden="true" />
            {reading ? "찾는 중" : "행사 찾기"}
          </button>
          {state && !state.ok ? (
            <p role="alert" className="m-0 text-[13px] text-urgent-text">
              {state.message}
            </p>
          ) : null}
        </div>
      </form>
      {state?.ok ? <Candidates key={state.key} url={state.url} title={state.title} events={state.events} notes={state.notes} /> : null}
    </div>
  );
}

type Progress = { kind: "waiting" | "reading" } | ImportEventResult;

function Candidates({ url, title, events, notes }: { url: string; title: string | null; events: ListedEvent[]; notes: string[] }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [progress, setProgress] = useState<Record<string, Progress>>(() =>
    Object.fromEntries(events.flatMap((e) => (e.existingId ? [[e.url, { kind: "existing", id: e.existingId } as const]] : []))),
  );
  const [running, setRunning] = useState(false);
  // 화면을 벗어나면 남은 행사는 가져오지 않는다
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const finished = (url: string) => progress[url]?.kind === "saved" || progress[url]?.kind === "existing";
  const open = events.filter((e) => !finished(e.url));
  const chosen = open.filter((e) => picked.includes(e.url));
  const savedCount = Object.values(progress).filter((p) => p.kind === "saved").length;

  async function run() {
    const queue = chosen.map((e) => e.url);
    setRunning(true);
    setProgress((p) => ({ ...p, ...Object.fromEntries(queue.map((u) => [u, { kind: "waiting" } as const])) }));
    for (const url of queue) {
      if (!alive.current) break;
      setProgress((p) => ({ ...p, [url]: { kind: "reading" } }));
      const r = await importListedEvent(url).catch((): ImportEventResult => ({ kind: "failed", message: "연결이 끊겼어요. 다시 해 주세요" }));
      setProgress((p) => ({ ...p, [url]: r }));
    }
    // 멈춘 경우 기다리던 행사는 다시 고를 수 있게
    setProgress((p) => Object.fromEntries(Object.entries(p).filter(([, v]) => v.kind !== "waiting")));
    setRunning(false);
  }

  return (
    <section className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-6 md:p-8">
      <div className="flex flex-col gap-2">
        <h2 className="m-0 text-[20px] leading-[1.4] font-bold">행사 {events.length}개를 찾았어요</h2>
        {[title, ...notes, "고른 행사만 상세 페이지를 읽어 '검토 전'에 저장해요. 다 가져올 때까지 이 화면을 열어 두세요."].filter(Boolean).map((n) => (
          <p key={n} className="m-0 text-[13px] leading-[1.6] break-words text-ink-3">
            {n}
          </p>
        ))}
        <Link href={`/events/sources?url=${encodeURIComponent(url)}`} className="w-fit text-[13px] font-semibold text-accent hover:text-accent-hover">
          이 페이지를 매일 확인하기
        </Link>
      </div>

      {open.length ? (
        <label className="flex w-fit cursor-pointer items-center gap-3 text-[14px] font-semibold">
          <input
            type="checkbox"
            disabled={running}
            checked={chosen.length === open.length}
            onChange={(ev) => setPicked(ev.target.checked ? open.map((e) => e.url) : [])}
            className="size-4 accent-[var(--color-accent)]"
          />
          모두 고르기
        </label>
      ) : null}

      <ul className="m-0 list-none border-t border-line p-0">
        {events.map((e) => (
          <li key={e.url} className="flex items-start gap-3 border-b border-line py-4">
            <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                disabled={running || finished(e.url)}
                checked={!finished(e.url) && picked.includes(e.url)}
                onChange={(ev) => setPicked((p) => (ev.target.checked ? [...p, e.url] : p.filter((u) => u !== e.url)))}
                className="mt-1 size-4 flex-none accent-[var(--color-accent)]"
              />
              <span className="flex min-w-0 flex-col gap-1">
                <span className="text-[15px] leading-[1.5] font-semibold break-words">{e.title}</span>
                <span className="text-[13px] text-ink-3">{dateText(e) ?? "날짜는 상세 페이지에서 확인"}</span>
                <ProgressText p={progress[e.url]} />
              </span>
            </label>
            <span className="flex flex-none items-center gap-3 text-[13px]">
              {finished(e.url) ? (
                <Link href={`/events/${(progress[e.url] as { id: string }).id}`} className="font-semibold text-accent">
                  보기
                </Link>
              ) : null}
              <a href={e.url} target="_blank" rel="noreferrer" aria-label={`${e.title} 원본 페이지`} className="p-1 text-ink-3 hover:text-ink">
                <ExternalLink size={16} strokeWidth={2} aria-hidden="true" />
              </a>
            </span>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center gap-4">
        <button type="button" onClick={run} disabled={running || !chosen.length} className={buttonClass("primary", "md", "w-full md:w-auto")}>
          {running ? "가져오는 중" : chosen.length ? `${chosen.length}개 가져오기` : "가져올 행사를 골라 주세요"}
        </button>
        <span role="status" className="text-[13px] text-ink-2">
          {savedCount ? (
            <>
              {savedCount}개를 저장했어요.{" "}
              {running ? null : (
                <Link href="/events" className="font-semibold text-accent">
                  검토하러 가기
                </Link>
              )}
            </>
          ) : null}
        </span>
      </div>
    </section>
  );
}

function dateText(e: ListedEvent) {
  const d = (v: string | null) => (v ? new Date(`${v}T00:00:00+09:00`) : null);
  return eventDateLabel(d(e.startDate), d(e.endDate));
}

function ProgressText({ p }: { p: Progress | undefined }) {
  if (!p) return null;
  if (p.kind === "failed") return <span className="text-[13px] text-urgent-text">{p.message}</span>;
  const label = { waiting: "기다리는 중", reading: "읽는 중", saved: "저장했어요", existing: "이미 있는 행사예요" }[p.kind];
  return <span className="text-[13px] font-semibold text-ink-2">{label}</span>;
}
