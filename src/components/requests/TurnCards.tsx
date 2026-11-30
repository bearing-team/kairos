import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { buttonClass } from "@/components/ui/Button";
import { REQUEST_STATUS, requestHref } from "@/lib/requests";
import { hasVerdict, isPending, VERDICT_LABEL, type ReviewPhase } from "@/lib/review";
import { formatKstRelative } from "@/lib/format";
import type { RoundRow } from "@/server/requests";
import { dueLabel } from "./view";

const card = "flex flex-col gap-3 rounded-xl border border-line bg-surface p-5";
const titleClass = "text-[16px] leading-[1.45] font-bold text-ink hover:text-accent";

function Due({ at, prefix = "", now }: { at: Date; prefix?: string; now: Date }) {
  const due = dueLabel(at, now);
  return (
    <span className={`inline-flex items-center gap-1 font-semibold ${due.urgent ? "text-urgent-text" : "text-ink-2"}`}>
      <CalendarClock size={13} strokeWidth={2.2} aria-hidden="true" />
      {prefix}
      {due.label}
    </span>
  );
}

const ACTION: Record<Exclude<ReviewPhase, "waiting">, string> = {
  unassigned: "리뷰 요청하기",
  outdated: "다시 리뷰 요청",
  fixing: "고치기",
  ready: "제출하기",
  stalled: "리뷰어 정하기",
};

/** 내가 담당한 초안 중 내 차례인 것. 하는 일은 모두 초안 화면에서 한다 */
export function OwnedCard({ o, now }: { o: { id: string; title: string; dueAt: Date | null; phase: ReviewPhase; line: string; comments: number }; now: Date }) {
  const href = requestHref(o.id, null);
  return (
    <article className={card}>
      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        <span className="rounded-full bg-[var(--status-review-bg)] px-2.5 py-1 font-semibold text-[var(--status-review-fg)]">담당한 초안</span>
        {o.dueAt ? <Due at={o.dueAt} prefix="공고 마감 " now={now} /> : null}
      </div>
      <Link href={href} className={titleClass}>
        {o.title}
      </Link>
      <p className="m-0 text-[14px] leading-[1.6] text-ink-2">
        {o.line}
        {o.comments ? ` · 열린 코멘트 ${o.comments}개` : ""}
      </p>
      {o.phase !== "waiting" ? (
        <Link href={href} className={buttonClass("soft", "sm", "w-fit")}>
          {ACTION[o.phase]}
        </Link>
      ) : null}
    </article>
  );
}

/** 내가 요청한 리뷰 한 차수. 사람마다 나누지 않고 몇 명이 답했는지로 묶는다 */
export function RoundCard({ r, now }: { r: RoundRow; now: Date }) {
  const asked = r.requests.filter((x) => x.status !== "canceled");
  const answered = asked.filter((x) => !isPending(x)).length;
  return (
    <article className={card}>
      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        <span className="rounded-full bg-[var(--status-review-bg)] px-2.5 py-1 font-semibold text-[var(--status-review-fg)]">{r.number}차 리뷰</span>
        <span className="font-semibold text-ink-2">{asked.length ? `${answered}/${asked.length}명 답함` : REQUEST_STATUS.canceled.label}</span>
        {r.dueAt && answered < asked.length ? <Due at={r.dueAt} now={now} /> : null}
        <span className="ml-auto text-ink-3">{formatKstRelative(r.createdAt, now)}</span>
      </div>
      <Link href={requestHref(r.applicationId, null)} className={titleClass}>
        {r.application.announcement.title}
      </Link>
      <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-2 p-0">
        {r.requests.map((x) => (
          <li key={x.to.id} className="flex items-center gap-2 text-[13px] text-ink-2">
            <Avatar name={x.to.name} email={x.to.email} size={24} />
            <span className="font-semibold">{x.to.name ?? x.to.email ?? "구성원"}</span>
            <span className={hasVerdict(x, "changes") ? "text-[var(--status-review-fg)]" : hasVerdict(x, "approved") ? "text-[var(--status-submitted-fg)]" : "text-ink-3"}>
              {isPending(x) ? "기다리는 중" : x.status === "done" && x.verdict ? VERDICT_LABEL[x.verdict] : REQUEST_STATUS[x.status].label}
            </span>
          </li>
        ))}
      </ul>
    </article>
  );
}
