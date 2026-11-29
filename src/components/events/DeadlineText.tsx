import { eventDateLabel, type Deadline } from "@/lib/events";

/** 신청 마감 한 줄. 7일 이내면 주황, 모르면 확인 필요 */
export function DeadlineText({ d }: { d: Deadline }) {
  if (d.kind === "unknown") return <span className="font-semibold text-check-fg">신청 마감 확인 필요</span>;
  if (d.kind === "closed") return <span className="text-ink-3">신청 마감됨</span>;
  return (
    <span className={`font-semibold ${d.urgent ? "text-urgent-text" : "text-ink-2"}`}>
      신청 마감 {eventDateLabel(d.date, null)} · {d.daysLeft === 0 ? "오늘" : `D-${d.daysLeft}`}
    </span>
  );
}
