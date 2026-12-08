"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus } from "lucide-react";
import { connectSuggestedSource, type EventSourceState } from "@/app/(app)/events/sources/actions";
import { FormMessage } from "@/components/form/fields";
import { buttonClass } from "@/components/ui/Button";
import type { SuggestedEventSource } from "@/lib/eventSources";

/** 행사 소스 화면의 "추천 소스": 누르면 바로 연결하고 첫 확인을 시작한다 */
export function SuggestedEventSources({ items }: { items: (SuggestedEventSource & { connected: boolean })[] }) {
  return (
    <section aria-labelledby="suggested-sources" className="flex flex-col gap-3">
      <h2 id="suggested-sources" className="m-0 text-[15px] font-bold text-ink">
        추천 소스
      </h2>
      <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-2">
        {items.map((s) => (
          <Suggested key={s.key} s={s} />
        ))}
      </ul>
    </section>
  );
}

function Suggested({ s }: { s: SuggestedEventSource & { connected: boolean } }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<EventSourceState>(null);
  const router = useRouter();
  const connect = () =>
    start(async () => {
      setMsg(await connectSuggestedSource(s.key));
      router.refresh();
    });

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5">
      <div className="flex flex-col gap-1">
        <span className="text-[15px] font-semibold text-ink">{s.name}</span>
        <span className="text-[13px] leading-relaxed text-ink-2">{s.description}</span>
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-3">
        {s.connected ? (
          <span className="inline-flex h-9 items-center gap-1.5 text-[13px] font-semibold text-ink-2">
            <Check size={15} strokeWidth={2.4} aria-hidden="true" />
            연결됨
          </span>
        ) : (
          <button type="button" disabled={pending} onClick={connect} className={buttonClass("soft", "sm")}>
            <Plus size={14} strokeWidth={2.4} aria-hidden="true" />
            {pending ? "연결하는 중" : "연결하기"}
          </button>
        )}
        <FormMessage state={msg} />
      </div>
    </li>
  );
}
