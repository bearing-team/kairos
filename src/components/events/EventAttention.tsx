import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { eventDateLabel, type Deadline } from "@/lib/events";

type Props = {
  deadlines: { id: string; title: string; status: string; deadline: Extract<Deadline, { kind: "date" }>; option: string | null }[];
  ended: { id: string; title: string; startDate: Date | null; endDate: Date | null }[];
  moreEnded: boolean;
};

/** 목록 위 "먼저 챙길 일": 신청 마감 7일 이내, 끝났는데 다녀왔는지 정하지 않은 행사. 없으면 그리지 않는다 */
export function EventAttention({ deadlines, ended, moreEnded }: Props) {
  if (!deadlines.length && !ended.length) return null;
  return (
    <section aria-labelledby="attention" className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-5 md:p-6">
      <h2 id="attention" className="m-0 text-[15px] font-bold">
        먼저 챙길 일
      </h2>
      <ul className="m-0 flex list-none flex-col p-0">
        {deadlines.map((d) => (
          <Item
            key={`d-${d.id}`}
            href={`/events/${d.id}`}
            tag={d.deadline.daysLeft === 0 ? "오늘" : `D-${d.deadline.daysLeft}`}
            urgent
            title={d.title}
            note={`${d.option ? `${d.option} ` : ""}신청 마감 ${eventDateLabel(d.deadline.date, null)}${d.status === "pending" ? " · 갈지 정해 주세요" : " · 신청하면 '신청 완료'로"}`}
          />
        ))}
        {ended.map((e) => (
          <Item key={`e-${e.id}`} href={`/events/${e.id}`} tag="끝남" title={e.title} note={`${eventDateLabel(e.startDate, e.endDate) ?? ""} · 다녀왔는지 표시해 주세요`} />
        ))}
      </ul>
      {moreEnded ? (
        <Link href="/events?tab=past" className="w-fit text-[13px] font-semibold text-accent hover:text-accent-hover">
          지난 행사에서 더 보기
        </Link>
      ) : null}
    </section>
  );
}

function Item({ href, tag, urgent = false, title, note }: { href: string; tag: string; urgent?: boolean; title: string; note: string }) {
  return (
    <li>
      <Link href={href} className="group -mx-2 flex items-center gap-3 rounded-md px-2 py-2.5 transition-colors duration-[120ms] hover:bg-row-hover">
        <span
          className={`flex h-6 min-w-12 flex-none items-center justify-center rounded-full px-2 text-[12px] font-bold ${urgent ? "text-urgent-text" : "bg-check-bg text-check-fg"}`}
          style={urgent ? { background: "var(--status-review-bg)" } : undefined}
        >
          {tag}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 md:flex-row md:items-baseline md:gap-3">
          <span className="min-w-0 truncate text-[14px] font-semibold">{title}</span>
          <span className="min-w-0 truncate text-[13px] text-ink-3">{note}</span>
        </span>
        <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="flex-none text-ink-disabled group-hover:text-ink-2" />
      </Link>
    </li>
  );
}
