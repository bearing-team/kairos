import type { EventStatus } from "@/lib/events";
import type { EventFitLevel } from "@/lib/eventFit";
import { EVENT_FIT_STYLE, EVENT_STATUS_STYLE, SIGN_DOC_STATUS_STYLE, STATUS_STYLE, type ApplicationStatus } from "@/lib/status";

function Chip({ s, className }: { s: { label: string; bg: string; fg: string }; className: string }) {
  return (
    <span
      className={`inline-flex h-7 items-center rounded-full px-3 text-[12px] font-semibold whitespace-nowrap ${className}`}
      style={{ background: s.bg, color: s.fg }}
    >
      {s.label}
    </span>
  );
}

/** h28 알약형 칩 (DESIGN.md StatusChip). 색은 status.ts만 쓴다 */
export function StatusChip({ status, className = "" }: { status: ApplicationStatus; className?: string }) {
  return <Chip s={STATUS_STYLE[status]} className={className} />;
}

export function EventStatusChip({ status, className = "" }: { status: EventStatus; className?: string }) {
  return <Chip s={EVENT_STATUS_STYLE[status]} className={className} />;
}

export function EventFitChip({ fit, className = "" }: { fit: EventFitLevel; className?: string }) {
  return <Chip s={EVENT_FIT_STYLE[fit]} className={className} />;
}

export function SignDocStatusChip({ status, className = "" }: { status: "draft" | "signed"; className?: string }) {
  return <Chip s={SIGN_DOC_STATUS_STYLE[status]} className={className} />;
}
