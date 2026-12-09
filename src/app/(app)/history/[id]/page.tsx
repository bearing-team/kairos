import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import type { TrackingRef } from "@/app/(app)/history/actions";
import { PageHeaderSkeleton } from "@/components/layout/PageHeader";
import { NoticeSchedule } from "@/components/tracking/NoticeSchedule";
import { ResultNotices } from "@/components/tracking/ResultNotices";
import { StepTrack } from "@/components/tracking/StepTrack";
import { memberName, type Member } from "@/components/tracking/SubmissionFields";
import { FinalDateDialog, MemoForm, PresetButtons, ResultDialog, RevertDialog, StepActions, StepDialog, SubmissionDialog, WithdrawDialog, type ResultValues, type StepValues } from "@/components/tracking/TrackingControls";
import { SubmittedFiles } from "@/components/tracking/SubmittedFiles";
import { shortDate } from "@/components/tracking/TrackingRow";
import { buttonClass } from "@/components/ui/Button";
import { StatusChip } from "@/components/ui/StatusChip";
import { formatKstRelative } from "@/lib/format";
import { kstDateString } from "@/lib/kst";
import { STATUS_STYLE } from "@/lib/status";
import { afterAgreement, hasEvent, isEvaluation, needsAttention, scheduleItems, scheduleText, STEP_STATE_LABEL, trackDday, trackNodes, type ScheduleItem } from "@/lib/tracking";
import { companyMembers } from "@/server/requests";
import { requireUser } from "@/server/session";
import { getTracking, type TrackingDetail } from "@/server/tracking/store";
import { getApplying } from "@/server/tracking/applying";
import { ApplyingDetail } from "@/components/tracking/ApplyingDetail";
import { prisma } from "@/server/db";

export const metadata = { title: "지원 현황 · Kairos" };

type Params = Promise<{ id: string }>;

export default function TrackingDetailPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<PageHeaderSkeleton />}>
      <Detail params={params} />
    </Suspense>
  );
}

const day = (d: Date | null) => (d ? kstDateString(d) : "");
const dots = (d: Date) => kstDateString(d).replaceAll("-", ".");

async function Detail({ params }: { params: Params }) {
  const me = await requireUser();
  const { id } = await params;
  const [app, applying, allMembers] = await Promise.all([getTracking(me, id), getApplying(me, id), companyMembers(me.companyId)]);
  const now = new Date();
  if (applying) return <ApplyingDetail app={applying} members={allMembers.map(({ id: memberId, name, email }) => ({ id: memberId, name, email }))} meId={me.id} now={now} />;
  if (!app) {
    // 제출 전으로 바뀐 지원(초안으로 쓰기·관심으로 되돌리기·지원하지 않기)은 그 화면으로 보낸다
    const other = await prisma.application.findFirst({ where: { id, companyId: me.companyId }, select: { status: true, announcement: { select: { id: true, recordOnly: true } } } });
    if (!other) notFound();
    if (other.status === "drafting" || other.status === "review") redirect(`/applications/${id}/draft`);
    redirect(other.announcement.recordOnly ? "/history" : `/announcements/${other.announcement.id}`);
  }

  const today = kstDateString(now);
  const members: Member[] = allMembers.map(({ id: memberId, name, email }) => ({ id: memberId, name, email }));
  const nameOf = (userId: string | null) => {
    const m = members.find((x) => x.id === userId);
    return m ? memberName(m) : null;
  };
  const target: TrackingRef = { id: app.id, version: app.trackingVersion };
  const schedule = scheduleItems(app, now);
  const next = schedule[0];
  const waiting = app.status === "submitted";
  const selected = app.status === "result_pass";
  const hasResult = selected || app.status === "result_fail";
  const failedStep = waiting && app.steps.find((s) => isEvaluation(s.kind) && s.state === "failed");
  const before = app.steps.filter((s) => s.kind !== "agreement");
  const agreements = app.steps.filter((s) => s.kind === "agreement");
  const result: ResultValues = {
    outcome: app.status === "result_pass" || app.status === "result_fail" ? app.status : "",
    resultAt: day(app.resultAt),
    awardText: app.awardText ?? "",
    resultNote: app.resultNote ?? "",
    lessonNote: app.lessonNote ?? "",
  };
  const submission: [string, ReactNode][] = [
    ["제출일", app.submittedAt ? dots(app.submittedAt) : "확인 필요"],
    ["제출한 사람", nameOf(app.submittedById)],
    ["제출 방법", app.submitMethod],
    ["접수번호", app.receiptNo],
    ["기관 문의처", app.agencyContact],
  ];
  const resultFacts = (
    [
      ["결과를 받은 날", app.resultAt ? dots(app.resultAt) : "확인 필요"],
      ["선정 내용", selected ? app.awardText : null],
      ["심사 피드백", app.resultNote],
      ["우리 회고", app.lessonNote],
    ] as const
  ).filter(([, v]) => v);

  // 상태 변경(ApplicationEvent)과 일정 변경·메모(TrackingLog)를 시간순으로 합친다
  const logs = [
    ...app.events.map((e) => ({
      id: e.id,
      at: e.createdAt,
      user: e.user,
      memo: false,
      text: `${e.from ? `${STATUS_STYLE[e.from].label} → ` : ""}${STATUS_STYLE[e.to].label}${e.reason ? ` (${e.reason})` : ""}`,
    })),
    ...app.trackingLogs.map((l) => ({ id: l.id, at: l.createdAt, user: l.user, memo: l.kind === "memo", text: l.text })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());

  return (
    <>
      <Link href="/history" className="-mb-4 inline-flex w-fit items-center gap-1.5 text-[14px] font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
        지원 현황
      </Link>

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[1_1_520px] flex-col gap-6">
          <header className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
              <StatusChip status={app.status} />
              {[app.announcement.organization, app.submittedAt ? `${dots(app.submittedAt)} 제출` : null].filter(Boolean).join(" · ")}
            </div>
            <h1 className="m-0 text-[26px] leading-[1.35] font-extrabold tracking-[-0.02em] break-words md:text-[28px]">{app.announcement.title}</h1>
            <StepTrack nodes={trackNodes(app)} urgent={!!next && (next.urgent || needsAttention(next))} />
          </header>

          <section aria-labelledby="steps" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="steps" className="m-0 mr-auto text-[20px] font-bold">
                진행 단계
              </h2>
              {waiting || selected ? (
                <NoticeSchedule
                  key={app.id}
                  target={target}
                  steps={app.steps.filter((s) => s.state === "pending").map(stepValues)}
                  final={{ date: day(app.finalResultDate), text: app.finalResultText ?? "" }}
                  members={members}
                />
              ) : null}
              <StepDialog target={target} members={members} kind={selected ? "agreement" : undefined} />
            </div>
            {waiting && !app.steps.length ? (
              <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-6">
                <p className="m-0 text-[14px] leading-[1.7] text-ink-2">이 사업의 평가 방식을 고르면 단계를 넣어요. 다르면 단계를 직접 추가해 주세요.</p>
                <PresetButtons target={target} />
              </div>
            ) : null}
            <ol className="m-0 list-none overflow-hidden rounded-xl border border-line bg-surface p-0">
              {before.map((s, i) => (
                <Step key={s.id} s={s} target={target} members={members} first={i === 0} last={i === before.length - 1} />
              ))}
              <li className="flex flex-col gap-1 border-b border-line px-6 py-5 last:border-b-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[15px] font-bold">최종 결과</span>
                  {waiting ? (
                    <FinalDateDialog target={target} date={day(app.finalResultDate)} text={app.finalResultText ?? ""} />
                  ) : (
                    <span className="text-[13px] font-semibold text-ink-2">{STATUS_STYLE[app.status].label}</span>
                  )}
                </div>
                <span className="text-[13px] text-ink-2">
                  {hasResult && app.resultAt ? `${shortDate(app.resultAt)} 결과 받음` : <DateLine label="결과 발표" date={app.finalResultDate} text={app.finalResultText} ended={!waiting} />}
                </span>
              </li>
              {agreements.map((s, i) => (
                <Step key={s.id} s={s} target={target} members={members} first={i === 0} last={i === agreements.length - 1} />
              ))}
            </ol>
          </section>

          <SubmittedFiles app={app} target={target} now={now} />
          <ResultNotices app={app} target={target} now={now} />

          {hasResult ? (
            <section aria-labelledby="result" className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 id="result" className="m-0 text-[20px] font-bold">
                  결과와 회고
                </h2>
                <ResultDialog target={target} values={result} today={today} trigger="고치기" className="inline-flex min-h-9 items-center rounded-full px-3 text-[13px] font-semibold text-accent hover:bg-accent-soft" />
              </div>
              <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-4 rounded-xl border border-line bg-surface p-6 sm:grid-cols-[112px_1fr]">
                {resultFacts.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-[13px] font-semibold text-ink-3">{k}</dt>
                    <dd className="m-0 -mt-3 text-[14px] leading-[1.7] break-words whitespace-pre-line sm:mt-0">{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}

          <section aria-labelledby="logs" className="flex flex-col gap-3">
            <h2 id="logs" className="m-0 text-[20px] font-bold">
              메모와 기록
            </h2>
            <div className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-6">
              <MemoForm applicationId={app.id} />
              <ol className="m-0 flex list-none flex-col gap-4 border-t border-line p-0 pt-5">
                {logs.map((l) => (
                  <li key={l.id} className="flex flex-col gap-1">
                    <span className="text-[12px] text-ink-3">
                      {formatKstRelative(l.at, now)} · {l.user ? memberName(l.user) : "시스템"}
                      {l.memo ? " · 메모" : ""}
                    </span>
                    <span className={`text-[14px] leading-[1.6] break-words whitespace-pre-line ${l.memo ? "text-ink" : "text-ink-2"}`}>{l.text}</span>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        </div>

        <aside aria-label="다음 일정과 제출 정보" className="flex w-full flex-none flex-col gap-5 rounded-xl border border-line bg-surface p-6 xl:sticky xl:top-10 xl:w-[360px]">
          <section aria-labelledby="next" className="flex flex-col gap-3">
            <h2 id="next" className="m-0 text-[15px] font-bold">
              다음 일정
            </h2>
            {failedStep ? (
              <p className="m-0 text-[14px] leading-[1.6]">
                <strong>{failedStep.label}</strong>에서 탈락으로 적었어요. 최종 결과를 미선정으로 기록할까요?
              </p>
            ) : next ? (
              <NextCard item={next} attendees={next.attendeeIds.flatMap((userId) => nameOf(userId) ?? [])} />
            ) : afterAgreement(app) ? (
              <p className="m-0 text-[14px] leading-[1.6] text-ink-2">협약까지 마쳤어요. 이후 보고·정산 일정은 Kairos에서 챙기지 않아요. 꼭 챙길 일정은 단계 추가에서 ‘기타’로 넣어 주세요.</p>
            ) : selected && !agreements.length ? (
              <p className="m-0 text-[14px] leading-[1.6] text-ink-2">협약 일정을 아직 넣지 않았어요.</p>
            ) : (
              <p className="m-0 text-[14px] text-ink-3">남은 일정이 없어요</p>
            )}
            {waiting ? (
              <ResultDialog target={target} values={result} today={today} trigger="최종 결과 기록" className={buttonClass("primary", "lg", "w-full")} />
            ) : selected && !agreements.length ? (
              <StepDialog target={target} members={members} kind="agreement" trigger="협약 일정 추가" triggerClass={buttonClass("primary", "lg", "w-full")} />
            ) : null}
          </section>

          <section aria-labelledby="submission" className="flex flex-col gap-3 border-t border-line pt-5">
            <div className="flex items-center justify-between gap-2">
              <h2 id="submission" className="m-0 text-[15px] font-bold">
                제출 정보
              </h2>
              <SubmissionDialog
                target={target}
                members={members}
                today={today}
                values={{
                  submittedAt: day(app.submittedAt),
                  submittedById: app.submittedById ?? "",
                  submitMethod: app.submitMethod ?? "",
                  receiptNo: app.receiptNo ?? "",
                  agencyContact: app.agencyContact ?? "",
                }}
              />
            </div>
            <dl className="m-0 grid grid-cols-[88px_1fr] gap-x-4 gap-y-2.5 text-[13px] leading-[1.5]">
              {submission.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-ink-3">{k}</dt>
                  <dd className={`m-0 min-w-0 break-words ${v ? "font-semibold" : "text-ink-3"}`}>{v || "아직 없음"}</dd>
                </div>
              ))}
            </dl>
          </section>

          <div className="flex flex-wrap gap-2 border-t border-line pt-5">
            {app.announcement.recordOnly ? (
              app.announcement.url ? (
                <a href={app.announcement.url} target="_blank" rel="noreferrer" className={buttonClass("soft", "sm")}>
                  원문 공고 <ExternalLink size={14} strokeWidth={2.2} aria-hidden="true" />
                </a>
              ) : null
            ) : (
              <Link href={`/announcements/${app.announcement.id}`} className={buttonClass("soft", "sm")}>
                공고 보기
              </Link>
            )}
            {app.drafts.length ? (
              <Link href={`/applications/${app.id}/draft`} className={buttonClass("soft", "sm")}>
                초안 보기
              </Link>
            ) : null}
          </div>

          <details className="text-[13px]">
            <summary className="cursor-pointer font-semibold text-ink-2">상태 바꾸기</summary>
            <div className="mt-3 flex flex-wrap gap-2">
              {waiting || selected ? <WithdrawDialog target={target} selected={selected} /> : null}
              {/* 밖에서 낸 기록은 리뷰할 초안이 없으므로 되돌리지 않는다 */}
              {waiting ? app.announcement.recordOnly ? null : <RevertDialog target={target} to="review" /> : <RevertDialog target={target} to="submitted" />}
            </div>
          </details>
        </aside>
      </div>
    </>
  );
}

function DateLine({ label, date, time, text, ended }: { label: string; date: Date | null; time?: string | null; text: string | null; ended: boolean }) {
  if (date) {
    return (
      <span>
        {label} {shortDate(date)}
        {time ? ` ${time}` : ""}
        {text ? ` · ${text}` : ""}
      </span>
    );
  }
  if (text) return <span>{`${label}: ${text}${ended ? "" : " · 정확한 날짜 확인 필요"}`}</span>;
  return ended ? <span className="text-ink-3">{label} 날짜 없음</span> : <span className="font-semibold text-check-fg">{label} 일정 확인 필요</span>;
}

const EVENT_LABEL = { document: "", presentation: "발표", site: "평가", agreement: "마감", other: "날짜" } as const;

function stepValues(s: TrackingDetail["steps"][number]): StepValues {
  return {
    id: s.id,
    kind: s.kind,
    label: s.label,
    eventDate: day(s.eventDate),
    eventTime: s.eventTime ?? "",
    eventText: s.eventText ?? "",
    place: s.place ?? "",
    url: s.url ?? "",
    resultDate: day(s.resultDate),
    resultText: s.resultText ?? "",
    attendeeIds: s.attendeeIds,
    memo: s.memo ?? "",
  };
}

function Step({ s, target, members, first, last }: { s: TrackingDetail["steps"][number]; target: TrackingRef; members: Member[]; first: boolean; last: boolean }) {
  const ended = s.state !== "pending";
  const attendees = members.filter((m) => s.attendeeIds.includes(m.id)).map(memberName);
  return (
    <li className="flex flex-col gap-3 border-b border-line px-6 py-5 last:border-b-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 text-[15px] font-bold break-words">
          {s.label} <span className={`text-[12px] font-semibold ${s.state === "failed" ? "text-urgent-text" : ended ? "text-[var(--status-submitted-fg)]" : "text-ink-3"}`}>{STEP_STATE_LABEL[s.state]}</span>
        </span>
        <StepDialog target={target} step={stepValues(s)} members={members} />
      </div>
      <div className="flex flex-col gap-1 text-[13px] leading-[1.6] text-ink-2">
        {hasEvent(s.kind) ? <DateLine label={EVENT_LABEL[s.kind]} date={s.eventDate} time={s.eventTime} text={s.eventText} ended={ended} /> : null}
        {isEvaluation(s.kind) ? <DateLine label="결과 발표" date={s.resultDate} text={s.resultText} ended={ended} /> : null}
        {s.place || attendees.length ? <span>{[s.place, attendees.length ? `${attendees.join(", ")} 참석` : null].filter(Boolean).join(" · ")}</span> : null}
        {s.memo ? <span className="break-words whitespace-pre-line text-ink-3">{s.memo}</span> : null}
        {s.url ? (
          <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex w-fit items-center gap-1 font-semibold text-accent hover:text-accent-hover">
            관련 주소 열기 <ExternalLink size={13} strokeWidth={2.2} aria-hidden="true" />
          </a>
        ) : null}
      </div>
      <StepActions key={`${s.kind}:${s.state}`} target={target} step={{ id: s.id, kind: s.kind, label: s.label }} state={s.state} first={first} last={last} />
    </li>
  );
}

function NextCard({ item, attendees }: { item: ScheduleItem; attendees: string[] }) {
  const attention = needsAttention(item);
  return (
    <div className="flex flex-col gap-1">
      {item.type === "date" && item.daysLeft !== null ? <span className={`text-[28px] leading-[1.3] font-extrabold tracking-[-0.02em] ${item.urgent ? "text-urgent-text" : "text-ink"}`}>{trackDday(item.daysLeft)}</span> : null}
      <span className={`text-[15px] leading-[1.5] font-bold break-words ${attention ? "text-urgent-text" : item.type === "unknown" ? "text-check-fg" : ""}`}>{scheduleText(item)}</span>
      {item.date && !attention ? <span className="text-[13px] text-ink-2">{[`${shortDate(item.date)}${item.time ? ` ${item.time}` : ""}`, item.place].filter(Boolean).join(" · ")}</span> : null}
      {attendees.length ? <span className="text-[13px] text-ink-2">{attendees.join(", ")} 참석</span> : null}
    </div>
  );
}
