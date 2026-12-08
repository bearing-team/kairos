import { Sparkles } from "lucide-react";
import { EventFitChip } from "@/components/ui/StatusChip";
import type { EventFitLevel } from "@/lib/eventFit";
import { FitRequestButton } from "./FitRequestButton";

export type EventFitData = {
  id: string;
  status: string;
  fitLevel: EventFitLevel | null;
  fitOption: string | null;
  fitReasons: string[];
  fitChecks: string[];
  fitError: string | null;
  stale: boolean; // 추천한 뒤 행사 내용이 바뀜
};

/** 참가 결정 칸 맨 위의 추천. 규칙 메모(ruleNotes)는 LLM 없이도 보인다 */
export function EventFit({ e, ruleNotes, canScore }: { e: EventFitData; ruleNotes: string[]; canScore: boolean }) {
  const pending = e.status === "pending";
  if (!e.fitLevel && !ruleNotes.length && !(pending && canScore)) return null;
  return (
    <section aria-labelledby="fit" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="fit" className="m-0 flex items-center gap-1.5 text-[15px] font-bold">
          <Sparkles size={15} strokeWidth={2.2} aria-hidden="true" className="text-accent" />
          추천
        </h2>
        {e.fitLevel ? <EventFitChip fit={e.fitLevel} /> : null}
      </div>

      {ruleNotes.length ? (
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px] leading-[1.5] font-semibold text-ink-2">
          {ruleNotes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      ) : null}

      {e.fitLevel ? (
        <>
          {e.fitOption ? (
            <p className="m-0 text-[14px] leading-[1.5]">
              <span className="text-ink-3">추천 방식</span> <span className="font-semibold">{e.fitOption}</span>
            </p>
          ) : null}
          {e.fitReasons.length ? (
            <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-[14px] leading-[1.5] text-ink-2">
              {e.fitReasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          ) : null}
          {e.fitChecks.length ? (
            <div className="flex flex-col gap-1 rounded-md bg-check-bg px-3 py-2 text-[13px] leading-[1.5] text-check-fg">
              <span className="font-semibold">가기 전에 확인할 점</span>
              <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                {e.fitChecks.map((c) => (
                  <li key={c}>· {c}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="m-0 text-[12px] text-ink-3">회사 프로필과 행사 안내만 보고 AI가 정리했어요. 프로필에 없는 내용은 확인할 점으로 남겨요.</p>
        </>
      ) : null}

      {pending && canScore && (!e.fitLevel || e.stale || e.fitError) ? (
        <div className="flex flex-col gap-2">
          {e.fitError ? <p className="m-0 text-[13px] text-urgent-text">추천을 만들지 못했어요 · {e.fitError}</p> : null}
          {!e.fitLevel && !e.fitError ? <p className="m-0 text-[13px] text-ink-3">아직 추천이 없어요.</p> : null}
          {e.stale && e.fitLevel ? <p className="m-0 text-[13px] text-ink-3">추천한 뒤 행사 내용이 바뀌었어요.</p> : null}
          <FitRequestButton eventId={e.id} label={e.fitLevel || e.fitError ? "다시 추천받기" : "추천 받기"} />
        </div>
      ) : null}
    </section>
  );
}
