import Link from "next/link";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { StatusButton } from "@/components/announcements/StatusButton";
import { ExcludeDialog } from "@/components/detail/ExcludeDialog";
import { buttonClass } from "@/components/ui/Button";
import { StatusChip } from "@/components/ui/StatusChip";
import { TimelineBar } from "@/components/ui/TimelineBar";
import { ddayLabel, timeline } from "@/lib/dday";
import { formatKstRelative } from "@/lib/format";
import { kstDateString } from "@/lib/kst";
import { STATUS_STYLE } from "@/lib/status";
import type { ApplyingDetail as Detail } from "@/server/tracking/applying";
import { ApplyInfoDialog } from "./ApplyInfoDialog";
import { ApplyingPrep, type PrepItem } from "./ApplyingPrep";
import { memberName, type Member } from "./SubmissionFields";
import { SubmitDialog } from "./SubmitDialog";
import { MemoForm, quietButton } from "./TrackingControls";
import { shortDate } from "./TrackingRow";

/** 지원 중(직접 신청) 상세: 왼쪽 준비할 것·메모와 기록, 오른쪽 접수 마감·신청 정보·상태 바꾸기 (docs/briefs/applying.md) */
export function ApplyingDetail({ app, members, meId, now }: { app: Detail; members: Member[]; meId: string; now: Date }) {
  const a = app.announcement;
  const nameOf = (id: string | null) => {
    const m = members.find((x) => x.id === id);
    return m ? memberName(m) : null;
  };
  const t = timeline(a.applyStart, a.applyEnd, now);
  const urgent = t.phase === "open" && t.urgent;
  const applyLink = a.applyUrl ?? a.url;
  const own = a.recordOnly;
  const today = kstDateString(now);

  const items: PrepItem[] = app.requiredDocs.map((d) => ({
    id: d.id,
    name: d.name,
    note: d.note,
    status: d.status,
    assigneeId: d.assigneeId,
    readyLine: d.readyAt ? [shortDate(d.readyAt, now), nameOf(d.readyById)].filter(Boolean).join(" ") : null,
  }));

  const info: [string, React.ReactNode][] = [
    [
      "신청 페이지",
      applyLink ? (
        <a href={applyLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold break-all text-accent hover:underline">
          {hostOf(applyLink)} 열기
          <ExternalLink size={13} strokeWidth={2.2} aria-hidden="true" className="flex-none" />
        </a>
      ) : null,
    ],
    ["신청 방법", app.submitMethod],
    ["담당", nameOf(app.ownerId)],
    ["기관 문의처", app.agencyContact],
  ];

  const logs = [
    ...app.events.map((e) => ({
      id: e.id,
      at: e.createdAt,
      user: e.user,
      memo: false,
      text: `${e.from ? `${STATUS_STYLE[e.from].label} → ` : ""}${STATUS_STYLE[e.to].label}${e.reason ? ` (${e.reason})` : ""}`,
    })),
    ...app.trackingLogs.map((l) => ({
      id: l.id,
      at: l.createdAt,
      user: l.user,
      memo: l.kind === "memo",
      text: l.text,
    })),
  ].sort((x, y) => y.at.getTime() - x.at.getTime());

  return (
    <>
      <Link href="/history" className="-mb-4 inline-flex w-fit items-center gap-1.5 text-[14px] font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
        지원 현황
      </Link>

      {/* 제목은 두 단 위에 두고, 좁은 화면에서는 마감·제출 패널이 제목 바로 아래에 오게 한다 */}
      <header className="-mb-2 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
          <StatusChip status="applying" />
          <span className="inline-flex h-7 items-center rounded-full bg-surface px-3 text-[12px] font-semibold text-ink-2">직접 신청</span>
          {a.organization ?? a.executingOrg}
        </div>
        <h1 className="m-0 max-w-[48rem] text-[26px] leading-[1.35] font-extrabold tracking-[-0.02em] break-words md:text-[28px]">{a.title}</h1>
      </header>

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[1_1_520px] flex-col gap-6">
          <ApplyingPrep applicationId={app.id} items={items} members={members} />

          <section aria-labelledby="memo" className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-6">
            <h2 id="memo" className="m-0 text-[20px] font-bold">
              메모와 기록
            </h2>
            <MemoForm applicationId={app.id} />
            {logs.length ? (
              <ol className="m-0 flex list-none flex-col gap-3 p-0">
                {logs.map((l) => (
                  <li key={l.id} className="grid grid-cols-[92px_1fr] gap-3 text-[13px] leading-[1.6]">
                    <time dateTime={l.at.toISOString()} className="text-ink-3 tabular-nums">
                      {formatKstRelative(l.at, now)}
                    </time>
                    <span className={`min-w-0 break-words whitespace-pre-line ${l.memo ? "text-ink" : "text-ink-2"}`}>
                      {l.user ? <span className="font-semibold">{memberName(l.user)} · </span> : null}
                      {l.text}
                    </span>
                  </li>
                ))}
              </ol>
            ) : null}
          </section>
        </div>

        <aside aria-label="접수 마감과 신청 정보" className="flex w-full flex-none max-xl:order-first flex-col gap-5 rounded-xl border border-line bg-surface p-6 xl:sticky xl:top-10 xl:w-[360px]">
          <section aria-labelledby="deadline" className="flex flex-col gap-3">
            <h2 id="deadline" className="m-0 text-[15px] font-bold">
              접수 마감
            </h2>
            {a.applyEnd ? (
              <p className={`m-0 text-[24px] leading-[1.3] font-extrabold tracking-[-0.02em] ${urgent ? "text-urgent-text" : "text-ink"}`}>
                {shortDate(a.applyEnd, now)} · {ddayLabel(t)}
              </p>
            ) : (
              <p className="m-0 text-[14px] font-semibold text-check-fg">마감일을 모르는 공고예요. 공고문에서 확인해 주세요.</p>
            )}
            {a.applyStart || a.applyEnd ? <TimelineBar t={t} start={a.applyStart} end={a.applyEnd} /> : null}
            <SubmitDialog
              applicationId={app.id}
              members={members}
              meId={meId}
              today={today}
              method={app.submitMethod ?? ""}
              contact={app.agencyContact ?? ""}
              className={buttonClass("primary", "lg", "w-full")}
            />
            <p className="m-0 text-[12px] leading-[1.5] text-ink-3">제출하면 제출일·접수번호를 적고, 이 화면이 결과 대기 화면으로 바뀌어요.</p>
          </section>

          <section aria-labelledby="apply-info" className="flex flex-col gap-3 border-t border-line pt-5">
            <div className="flex items-center justify-between gap-2">
              <h2 id="apply-info" className="m-0 text-[15px] font-bold">
                신청 정보
              </h2>
              <ApplyInfoDialog
                applicationId={app.id}
                own={own}
                members={members}
                values={{
                  submitMethod: app.submitMethod ?? "",
                  agencyContact: app.agencyContact ?? "",
                  ownerId: app.ownerId ?? "",
                  applyEnd: a.applyEnd ? kstDateString(a.applyEnd) : "",
                  url: a.url ?? "",
                }}
              />
            </div>
            <dl className="m-0 grid grid-cols-[88px_1fr] gap-x-4 gap-y-2.5 text-[13px] leading-[1.5]">
              {info.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-ink-3">{k}</dt>
                  <dd className={`m-0 min-w-0 break-words ${v ? "font-semibold" : "text-ink-3"}`}>{v || "아직 없음"}</dd>
                </div>
              ))}
            </dl>
          </section>

          {own ? null : (
            <div className="flex flex-wrap gap-2 border-t border-line pt-5">
              <Link href={`/announcements/${a.id}`} className={buttonClass("soft", "sm")}>
                공고 보기
              </Link>
            </div>
          )}

          <details className="text-[13px]">
            <summary className="cursor-pointer font-semibold text-ink-2">상태 바꾸기</summary>
            <div className="mt-3 flex flex-wrap gap-2">
              {/* 직접 넣은 공고는 첨부 양식이 없어 초안을 쓸 수 없다 */}
              {own ? null : (
                <>
                  <StatusButton applicationId={app.id} to="drafting" label="Kairos로 초안 쓰기" pendingLabel="시작하는 중" redirectTo={`/applications/${app.id}/draft`} className={quietButton} />
                  <StatusButton applicationId={app.id} to="interested" label="관심으로 되돌리기" redirectTo={`/announcements/${a.id}`} className={quietButton} />
                </>
              )}
              <ExcludeDialog applicationId={app.id} label="지원하지 않기" className={quietButton} />
            </div>
          </details>
        </aside>
      </div>
    </>
  );
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "링크";
  }
}
