import { Check } from "lucide-react";
import type { Step } from "@/lib/reviewSteps";

/** 초안 화면 위 단계 표시 (결재 흐름처럼). 지난 단계 = 보라 원 + 체크, 지금 = 링, 남은 단계 = 회색 */
export function ReviewSteps({ steps }: { steps: Step[] }) {
  return (
    <nav aria-label="진행 단계" className="overflow-x-auto rounded-xl border border-line bg-surface px-4 py-4 md:px-6">
      <ol className="m-0 flex min-w-max list-none items-start p-0">
        {steps.map((s, i) => (
          <li key={s.key} aria-current={s.state === "current" ? "step" : undefined} className="flex flex-1 items-start">
            <div className="flex min-w-[112px] flex-col items-center gap-2 px-1 text-center">
              <span
                aria-hidden="true"
                className={[
                  "flex size-8 items-center justify-center rounded-full text-[13px] font-semibold",
                  s.state === "done" ? "bg-accent text-white" : s.state === "current" ? "border-2 border-accent bg-surface text-accent-text shadow-ring" : "border border-line-strong bg-surface text-ink-3",
                ].join(" ")}
              >
                {s.state === "done" ? <Check size={15} strokeWidth={2.6} /> : i + 1}
              </span>
              <span className="flex flex-col gap-0.5">
                <span className={`text-[13px] leading-[1.4] font-semibold ${s.state === "todo" ? "text-ink-3" : "text-ink"}`}>{s.label}</span>
                <span className={`text-[12px] leading-[1.4] ${s.state === "current" ? "font-medium text-accent-text" : "text-ink-3"}`}>
                  <span className="sr-only">{s.state === "done" ? "끝남, " : s.state === "current" ? "지금, " : "남음, "}</span>
                  {s.sub}
                </span>
              </span>
            </div>
            {i < steps.length - 1 ? <span aria-hidden="true" className={`mt-4 h-0.5 min-w-6 flex-1 rounded-full ${s.state === "done" ? "bg-accent" : "bg-track"}`} /> : null}
          </li>
        ))}
      </ol>
    </nav>
  );
}
