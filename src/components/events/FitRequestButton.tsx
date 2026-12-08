"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { requestEventFit } from "@/app/(app)/events/actions";

/** 추천은 응답 뒤에 만든다 → 몇 번 새로고침해서 받아 간다 */
const REFRESH_AT = [4_000, 10_000, 20_000, 35_000];

export function FitRequestButton({ eventId, label }: { eventId: string; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    if (!waiting) return;
    const timers = REFRESH_AT.map((ms, i) => setTimeout(() => (router.refresh(), i === REFRESH_AT.length - 1 && setWaiting(false)), ms));
    return () => timers.forEach(clearTimeout);
  }, [waiting, router]);

  return (
    <div className="flex flex-col gap-1">
      <Button
        type="button"
        variant="soft"
        size="sm"
        disabled={pending || waiting}
        onClick={() =>
          start(async () => {
            const r = await requestEventFit(eventId);
            setMsg({ ok: r.ok, text: r.ok ? "추천을 만들고 있어요. 잠시 뒤에 보여요" : r.message });
            if (r.ok) setWaiting(true);
          })
        }
        className="w-fit"
      >
        {pending || waiting ? "만드는 중…" : label}
      </Button>
      {msg ? (
        <p role="status" className={`m-0 text-[12px] ${msg.ok ? "text-ink-3" : "text-urgent-text"}`}>
          {msg.text}
        </p>
      ) : null}
    </div>
  );
}
