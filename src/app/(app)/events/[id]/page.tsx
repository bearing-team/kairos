import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertCircle, ArrowLeft, CalendarCheck, CalendarPlus, ExternalLink, Pencil } from "lucide-react";
import { DeadlineText } from "@/components/events/DeadlineText";
import { EventFit } from "@/components/events/EventFit";
import { AttendeePicker, EventMemo, EventStatusActions, OptionCheckbox } from "@/components/events/EventControls";
import { PageHeaderSkeleton } from "@/components/layout/PageHeader";
import { buttonClass } from "@/components/ui/Button";
import { EventStatusChip } from "@/components/ui/StatusChip";
import { eventDdayLabel } from "@/lib/dday";
import { allowedEventNext, checkEventTransition, EVENT_OPTION_LABEL, eventDateLabel, eventEnded, eventFollowUp, nextDeadline } from "@/lib/events";
import { formatKstRelative } from "@/lib/format";
import { EVENT_STATUS_STYLE } from "@/lib/status";
import { eventRuleNotes } from "@/lib/eventFit";
import { companyOf } from "@/server/company";
import { eventFitHash } from "@/server/events/fit";
import { getEvent } from "@/server/events/store";
import { llmConfigured } from "@/server/llm";
import { companyMembers } from "@/server/requests";
import { requireUser } from "@/server/session";

type Params = Promise<{ id: string }>;

export default function EventDetailPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<PageHeaderSkeleton />}>
      <Detail params={params} />
    </Suspense>
  );
}

async function Detail({ params }: { params: Params }) {
  const me = await requireUser();
  const { id } = await params;
  const [e, members, company] = await Promise.all([getEvent(me, id), companyMembers(me.companyId), companyOf(me.companyId)]);
  if (!e) notFound();

  const now = new Date();
  const ended = eventEnded(e.startDate, e.endDate, now);
  // 이유는 누를 때 받으므로 여기서는 빈 이유 때문에 "안 감"이 빠지지 않게 한다.
  // 끝난 행사는 다녀왔는지만 정한다 (다녀옴에서 되돌리기는 남긴다)
  const next = allowedEventNext(e.status).filter(
    (to) => checkEventTransition(e.status, to, e.startDate, now, "-").ok && (!ended || e.status === "attended" || to === "attended" || to === "skipped"),
  );
  const followUp = eventFollowUp(e, now);
  const attended = e.status === "attended";
  const noDeadline = e.options.filter((o) => !o.applyEnd && !o.applyText);
  const checks = [
    ...(!e.startDate ? ["행사일이 정해졌는지"] : []),
    ...(!e.options.length ? ["참가 방식과 신청 마감일"] : noDeadline.length ? [`신청 마감일 (${noDeadline.map((o) => o.label).join(", ")})`] : []),
    ...e.checks,
  ];
  const facts = (
    [
      ["일시", e.dateText ?? eventDateLabel(e.startDate, e.endDate)],
      ["장소", e.venue ?? e.region],
      ["주최·주관", e.organizer],
      ["참가 대상", e.target],
    ] as const
  ).filter(([, v]) => v);

  const memo = (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="memo" className="m-0 text-[20px] font-bold">
          {attended ? "다녀온 기록" : "메모"}
        </h2>
        {attended ? <p className="m-0 text-[13px] text-ink-3">다음에 비슷한 행사를 고를 때 참고해요.</p> : null}
      </div>
      <EventMemo
        eventId={e.id}
        memo={e.memo ?? ""}
        placeholder={attended ? "누구를 만났는지, 무엇을 얻었는지, 이어서 할 일을 남겨 두세요" : "준비할 것, 만날 사람, 다음에 할 일을 남겨 두세요"}
      />
    </section>
  );

  return (
    <>
      <Link href="/events" className="-mb-4 inline-flex w-fit items-center gap-1.5 text-[14px] font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
        행사
      </Link>

      {/* 좁은 화면: 행사 정보 → 참가 결정 → 소개·메모. 넓은 화면: 오른쪽에 참가 결정 고정 */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:grid-rows-[auto_1fr]">
        <div className="flex min-w-0 flex-col gap-6 xl:col-start-1 xl:row-start-1">
          <header className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-ink-2">
              <EventStatusChip status={e.status} />
              {[eventDateLabel(e.startDate, e.endDate), eventDdayLabel(e.startDate, e.endDate, now)].filter(Boolean).join(" · ")}
            </div>
            <h1 className="m-0 text-[26px] leading-[1.35] font-extrabold tracking-[-0.02em] break-words md:text-[28px]">{e.title}</h1>
          </header>

          <section aria-label="행사 정보" className="flex flex-col gap-6 rounded-xl border border-line bg-surface p-6">
            {facts.length ? (
              <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-[112px_1fr]">
                {facts.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-[13px] font-semibold text-ink-3">{k}</dt>
                    <dd className="m-0 -mt-3 text-[14px] leading-[1.6] break-words whitespace-pre-line sm:mt-0">{v}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="m-0 text-[14px] text-ink-3">일시·장소 정보가 없어요. 고치기에서 채워 주세요.</p>
            )}
            <div className="flex flex-wrap gap-2">
              {e.url ? (
                <a href={e.url} target="_blank" rel="noreferrer" className={buttonClass("soft", "sm")}>
                  행사 페이지 <ExternalLink size={14} strokeWidth={2.2} aria-hidden="true" />
                  <span className="sr-only">(새 창)</span>
                </a>
              ) : null}
              {e.startDate ? (
                <a href={`/api/events/${e.id}/ics`} download className={buttonClass("soft", "sm")}>
                  <CalendarPlus size={14} strokeWidth={2.2} aria-hidden="true" />
                  캘린더에 추가
                </a>
              ) : null}
              <Link href={`/events/${e.id}/edit`} className={buttonClass("soft", "sm")}>
                <Pencil size={14} strokeWidth={2.2} aria-hidden="true" />
                고치기
              </Link>
            </div>
          </section>

          {e.options.length ? (
            <section aria-labelledby="options" className="flex flex-col gap-3">
              <h2 id="options" className="m-0 text-[20px] font-bold">
                참가 방식
              </h2>
              <ul className="m-0 list-none overflow-hidden rounded-xl border border-line bg-surface p-0">
                {e.options.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center justify-between gap-4 border-b border-line px-6 py-5 last:border-b-0">
                    <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1">
                      <span className="text-[15px] font-bold break-words">
                        {o.label} <span className="text-[12px] font-semibold text-ink-3">{EVENT_OPTION_LABEL[o.kind]}</span>
                      </span>
                      <span className="text-[13px]">
                        <DeadlineText d={nextDeadline([o], now)} going={e.status === "going" && o.selected} />
                        {o.applyEnd && o.applyText ? <span className="text-ink-3"> · {o.applyText}</span> : null}
                      </span>
                      {o.note ? <span className="text-[13px] leading-[1.5] text-ink-3">{o.note}</span> : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-4">
                      <OptionCheckbox eventId={e.id} optionId={o.id} label={o.label} selected={o.selected} />
                      {o.applyUrl ? (
                        <a href={o.applyUrl} target="_blank" rel="noreferrer" aria-label={`${o.label} 신청 페이지 (새 창)`} className={buttonClass("soft", "sm")}>
                          신청 페이지 <ExternalLink size={14} strokeWidth={2.2} aria-hidden="true" />
                        </a>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <aside
          aria-label="참가 결정"
          className="flex min-w-0 flex-col gap-5 self-start rounded-xl border border-line bg-surface p-6 xl:sticky xl:top-10 xl:col-start-2 xl:row-span-2 xl:row-start-1"
        >
          {followUp === "attendance" ? (
            <p className="m-0 flex items-start gap-2 rounded-md bg-check-bg px-4 py-3 text-[14px] leading-[1.5] font-semibold text-check-fg">
              <CalendarCheck size={16} strokeWidth={2.2} aria-hidden="true" className="mt-0.5 flex-none" />
              행사가 끝났어요. 다녀왔는지 표시하고 기록을 남겨 주세요.
            </p>
          ) : null}

          {!ended ? (
            <EventFit
              e={{ ...e, stale: !!e.fitHash && e.fitHash !== eventFitHash(e) }}
              ruleNotes={e.status === "pending" ? eventRuleNotes(company, e) : []}
              canScore={llmConfigured()}
            />
          ) : null}

          {checks.length && !ended ? (
            <section aria-labelledby="checks" className="flex flex-col gap-3">
              <h2 id="checks" className="m-0 text-[15px] font-bold">
                확인 필요
              </h2>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {checks.map((c, i) => (
                  <li key={i} className="flex items-start gap-2 text-[14px] leading-[1.5]">
                    <AlertCircle size={16} strokeWidth={2.2} aria-hidden="true" className="mt-0.5 flex-none text-urgent" />
                    <span className="min-w-0 break-words">{c}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section aria-labelledby="attendees" className="flex flex-col gap-3">
            <h2 id="attendees" className="m-0 text-[15px] font-bold">
              {attended ? "다녀온 사람" : "참석자"}
            </h2>
            <AttendeePicker eventId={e.id} users={members.map(({ id, name, email }) => ({ id, name, email }))} selected={e.attendeeIds} />
          </section>

          <div className="border-t border-line pt-5">
            <EventStatusActions key={e.status} eventId={e.id} status={e.status} next={next} ended={ended} />
          </div>

          <section aria-labelledby="history" className="flex flex-col gap-2 border-t border-line pt-4">
            <h2 id="history" className="m-0 text-[13px] font-semibold text-ink-3">
              기록
            </h2>
            <ol className="m-0 flex list-none flex-col gap-1.5 p-0 text-[12px] leading-[1.5] text-ink-3">
              {e.logs.map((l) => (
                <li key={l.id}>
                  {formatKstRelative(l.createdAt, now)} · {l.user?.name ?? l.user?.email ?? (!l.from && !e.createdById && e.source ? e.source.name : "구성원")} ·{" "}
                  {l.from ? `${EVENT_STATUS_STYLE[l.from].label} → ${EVENT_STATUS_STYLE[l.to].label}` : "행사 추가"}
                  {l.reason ? ` (${l.reason})` : ""}
                </li>
              ))}
            </ol>
          </section>
        </aside>

        <div className="flex min-w-0 flex-col gap-6 xl:col-start-1 xl:row-start-2">
          {attended ? memo : null}

          {e.summary ? (
            <section aria-labelledby="summary" className="flex flex-col gap-3">
              <h2 id="summary" className="m-0 text-[20px] font-bold">
                소개
              </h2>
              <div className="rounded-xl border border-line bg-surface p-6 text-[15px] leading-[1.75] break-words whitespace-pre-line text-ink-2">{e.summary}</div>
            </section>
          ) : null}

          {e.sourceText ? (
            <details className="rounded-xl border border-line bg-surface p-6">
              <summary className="cursor-pointer text-[14px] font-semibold text-ink-2">받은 안내문 보기</summary>
              <div className="mt-4 text-[14px] leading-[1.7] break-words whitespace-pre-wrap text-ink-2">{e.sourceText}</div>
            </details>
          ) : null}

          {attended ? null : memo}
        </div>
      </div>
    </>
  );
}
