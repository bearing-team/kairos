import { Check, X } from "lucide-react";
import { TRACK_NODE_LABEL, type TrackNode } from "@/lib/tracking";

/** 단계 줄: 끝난 단계는 체크, 지금 단계는 채운 점(급하면 주황), 남은 단계는 빈 점. 색만으로 구분하지 않게 글자를 같이 쓴다 */
export function StepTrack({ nodes, urgent }: { nodes: TrackNode[]; urgent: boolean }) {
  return (
    <ol aria-label="진행 단계" className="m-0 flex list-none flex-wrap items-center gap-x-2 gap-y-1.5 p-0 text-[12px] leading-[1.4]">
      {nodes.map((n, i) => (
        <li key={n.key} className="flex items-center gap-2">
          {i ? <span aria-hidden="true" className="h-px w-4 bg-line-strong" /> : null}
          <span className={`flex items-center gap-1.5 ${n.state === "current" ? `font-bold ${urgent ? "text-urgent-text" : "text-accent"}` : n.state === "done" ? "font-semibold text-ink-2" : "text-ink-3"}`}>
            <Mark state={n.state} urgent={urgent} />
            {n.label}
            <span className="sr-only">({TRACK_NODE_LABEL[n.state]})</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function Mark({ state, urgent }: { state: TrackNode["state"]; urgent: boolean }) {
  if (state === "done") return <Check size={14} strokeWidth={2.6} aria-hidden="true" className="flex-none text-[var(--status-submitted-fg)]" />;
  if (state === "failed" || state === "canceled") return <X size={14} strokeWidth={2.4} aria-hidden="true" className="flex-none" />;
  if (state === "current") return <span aria-hidden="true" className={`size-2.5 flex-none rounded-full ${urgent ? "bg-urgent" : "bg-accent"}`} />;
  return <span aria-hidden="true" className="size-2.5 flex-none rounded-full border-[1.5px] border-line-strong" />;
}
