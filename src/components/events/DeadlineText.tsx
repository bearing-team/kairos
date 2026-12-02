import { eventDateLabel, type Deadline } from "@/lib/events";

/**
 * 신청 마감 한 줄. 7일 이내면 주황, 모르면 확인 필요.
 * going = 갈 예정인데 아직 신청 완료가 아님 → 마감이 지났으면 신청했는지 묻는다
 */
export function DeadlineText({ d, going = false }: { d: Deadline; going?: boolean }) {
  if (d.kind === "unknown") return <span className="font-semibold text-check-fg">신청 마감 확인 필요</span>;
  if (d.kind === "text") return <span className="font-semibold text-ink-2">신청 마감 {d.text}</span>;
  if (d.kind === "closed") {
    return going ? <span className="font-semibold text-check-fg">신청 마감 지남 · 신청했는지 확인</span> : <span className="text-ink-3">신청 마감됨</span>;
  }
  return (
    <span className={`font-semibold ${d.urgent ? "text-urgent-text" : "text-ink-2"}`}>
      신청 마감 {eventDateLabel(d.date, null)} · {d.daysLeft === 0 ? "오늘" : `D-${d.daysLeft}`}
    </span>
  );
}
