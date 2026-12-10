import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { AlertCircle, ArrowLeft, Download, FileText, Info, Paperclip } from "lucide-react";
import { PageHeaderSkeleton } from "@/components/layout/PageHeader";
import { StatusChip } from "@/components/ui/StatusChip";
import { buttonClass } from "@/components/ui/Button";
import { SectionCard } from "@/components/draft/SectionCard";
import { RequiredDocs } from "@/components/draft/RequiredDocs";
import { DraftPoller } from "@/components/draft/DraftPoller";
import { GenerateMissingButton, RestartDraftButton, RetryDraftButton, StartDraftButton } from "@/components/draft/StartDraftButton";
import { CheckJump } from "@/components/draft/CheckJump";
import { needsWriting } from "@/lib/draftWork";
import { formatKstRelative } from "@/lib/format";
import { requireUser } from "@/server/session";
import { getDraftPage } from "@/server/drafts";
import { llmConfigured } from "@/server/llm";
import { TEMPLATE_LABEL, type TemplateType } from "@/server/drafting/templates";
import { ExportMenu } from "@/components/draft/ExportMenu";
import { FormFillSheet, type FillField } from "@/components/draft/FormFillSheet";
import { WebFormSheet } from "@/components/draft/WebFormSheet";
import { isWebMeta } from "@/lib/autofill/webDraft";
import type { CommentView } from "@/components/draft/CommentThread";
import { HelpRequestButton, HelpRequestProvider } from "@/components/requests/HelpRequest";
import { RequestCard } from "@/components/requests/RequestCard";
import { RequestTarget } from "@/components/requests/RequestTarget";
import { dueLabel, toRequestView } from "@/components/requests/view";
import { applicationRequests, companyMembers } from "@/server/requests";
import { kstDateString } from "@/lib/kst";
import { isTracked } from "@/lib/transitions";
import { SubmitDialog } from "@/components/tracking/SubmitDialog";
import { ApprovalChanges, ChangesBar, ChangesProvider } from "@/components/review/Changes";
import { DraftMenu } from "@/components/review/DraftMenu";
import { ReviewBar } from "@/components/review/ReviewBar";
import { OwnerSelect, ReviewPanel } from "@/components/review/ReviewPanel";
import { ReviewRequestButton } from "@/components/review/ReviewRequestDialog";
import { UnsavedProvider } from "@/components/review/Unsaved";
import { ActivityLog } from "@/components/review/ActivityLog";
import { applicationActivity } from "@/server/activity";
import { nowHint, reviewerRows } from "@/components/review/view";
import { prisma } from "@/server/db";
import { allRounds, changedAfterApproval, changedSinceReview, contentHash, lastReview, openComments as countOpenComments, personName } from "@/server/reviewState";
import { reviewSteps, roundOutcome } from "@/lib/reviewSteps";
import { ReviewSteps } from "@/components/review/ReviewSteps";
import { ReviewHistory } from "@/components/review/ReviewHistory";
import { draftCounts, hasVerdict, isPending, phaseLine, reviewPhase } from "@/lib/review";

export default function DraftPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string }> }) {
  return (
    <Suspense fallback={<PageHeaderSkeleton />}>
      <Draft params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const KIND = { notice: "공고문", form: "양식", other: "첨부" } as const;

async function Draft({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string }> }) {
  await connection();
  const me = await requireUser();
  const { id } = await params;
  const { v } = await searchParams;
  // 같이 읽되, 우리 회사 지원이 아니면(data 없음) 나머지는 쓰지 않는다
  const [data, reqs, allMembers, rounds, commentCounts, last, activity] = await Promise.all([
    getDraftPage(id, me.companyId, v ? Number(v) || undefined : undefined),
    applicationRequests(me, id),
    companyMembers(me.companyId),
    allRounds(prisma, id),
    countOpenComments([id]),
    lastReview(id, me.companyId, me.id),
    applicationActivity(id, me.companyId),
  ]);
  if (!data) notFound();
  const { app, draft } = data;
  const round = rounds.at(-1) ?? null;
  const users = allMembers.map(({ id: userId, name, email }) => ({ id: userId, name, email }));
  const a = app.announcement;
  const llm = llmConfigured();
  const now = new Date();

  const sections = draft?.sections ?? [];
  const { filled, empty, checks } = draftCounts(sections);
  const working = !!draft && (draft.status === "preparing" || draft.status === "generating" || sections.some((s) => s.status === "generating"));
  const who = (u: { name: string | null; email: string | null } | null) => u?.name ?? u?.email ?? "팀원";
  const commentsOf = (sec: (typeof sections)[number]): CommentView[] =>
    sec.comments.map((c) => ({
      id: c.id,
      body: c.body,
      when: formatKstRelative(c.createdAt, now),
      author: c.author,
      resolved: c.resolvedAt ? { by: who(c.resolvedBy), when: formatKstRelative(c.resolvedAt, now) } : null,
      replies: c.replies.map((r) => ({ id: r.id, body: r.body, when: formatKstRelative(r.createdAt, now), author: r.author })),
      suggestion:
        c.suggestion === null
          ? null
          : { text: c.suggestion, base: c.suggestionBase ?? "", applied: c.appliedAt ? { by: who(c.appliedBy), when: formatKstRelative(c.appliedAt, now) } : null },
    }));
  const openComments = sections.flatMap((sec) => sec.comments.filter((c) => !c.resolvedAt).map((c) => ({ sec, c })));
  // AI가 새로 쓸 섹션 (글이 남은 실패는 빼서 빈 섹션 쓰기가 덮어쓰지 않게)
  const missing = sections.filter(needsWriting).length;
  const checkOrders = sections.filter((s) => s.content.trim() && s.needsCheck.length).map((s) => s.order);
  const fill = draft?.templateSource === "fill";
  const web = draft?.templateSource === "web";
  const toc = sections.length > 0 && !fill && !web;
  const unit = fill || web ? "칸" : "섹션";
  const helpers = allMembers.filter((u) => u.id !== me.id).map((u) => ({ id: u.id, name: personName(u), noSlack: !u.slackUserId }));

  // 리뷰: 이전 버전을 볼 때는 결과를 보내거나 요청할 수 없다
  const latest = !!draft && draft.id === app.drafts[0]?.id;
  const inReview = app.status === "review";
  const tracked = isTracked(app.status);
  const phase = reviewPhase(round, app.drafts[0]?.id ?? null);
  const active = inReview && latest && !!round && phase !== "outdated";
  const mineReq = active ? round.requests.find((r) => r.toId === me.id) : undefined;
  const reviewing = !!mineReq && isPending(mineReq);
  const pendingPeople = round?.requests.filter(isPending).map((r) => personName(r.to)) ?? [];
  const changesCount = round?.requests.filter((r) => hasVerdict(r, "changes")).length ?? 0;
  const owner = users.find((u) => u.id === app.ownerId) ?? null;
  // 담당자가 아니면 같은 버튼을 보조 모양으로 (대신할 수는 있지만 권하지 않는다)
  const lead = buttonClass(!inReview || !app.ownerId || app.ownerId === me.id ? "primary" : "soft", "md");
  const seen = contentHash(sections);
  const myComments = round ? openComments.filter(({ c }) => c.author.id === me.id && c.createdAt >= round.createdAt).length : 0;
  const sinceMine = reviewing && draft ? changedSinceReview(last, draft.id, sections) : null;
  const changedAfter = active ? changedAfterApproval(round, sections) : [];
  const answering = new Set((round && inReview && phase !== "outdated" ? round.requests : []).filter((r) => r.status !== "canceled" && r.status !== "declined").map((r) => r.toId));
  const submit = { applicationId: app.id, members: users, meId: me.id, today: kstDateString(now) };
  const canRequest = latest && !working && sections.length > 0 && !tracked && app.status !== "excluded";
  const nowLine = inReview ? phaseLine(phase, { pending: pendingPeople, changes: changesCount, owner: owner ? personName(owner) : null }) : null;
  const previousOpen = latest ? (commentCounts.get(app.id)?.previous ?? []) : [];
  const requiredDocs = app.requiredDocs.filter((d) => d.required && d.status !== "na");
  const steps =
    draft && app.status !== "excluded" && app.status !== "applying"
      ? reviewSteps({
          status: app.status,
          rounds,
          latestDraftId: app.drafts[0]?.id ?? null,
          myTurn: reviewing,
          docs: { ready: requiredDocs.filter((d) => d.status === "ready").length, total: requiredDocs.length },
        })
      : null;
  const pastRounds = rounds.slice(0, -1).reverse().map((r) => ({
    number: r.number,
    requestedBy: personName(r.requestedBy),
    when: formatKstRelative(r.createdAt, now),
    outcome: roundOutcome(r),
    rows: reviewerRows(r, now),
  }));

  const requestPanel = (
    <section aria-labelledby="requests-title" className="flex flex-col gap-3">
      <h2 id="requests-title" className="m-0 flex items-center gap-2 text-[15px] font-semibold">
        도움 요청
        {reqs.open.length ? <span className="rounded-full bg-chip px-2 text-[12px] leading-[22px] font-semibold text-ink-2">{reqs.open.length}</span> : null}
      </h2>
      {reqs.open.map((r) => (
        <RequestCard key={r.id} r={toRequestView(r, me.id, now)} compact />
      ))}
      <HelpRequestButton />
      {reqs.closed.length ? (
        <details className="text-[13px]">
          <summary className="cursor-pointer text-ink-3">끝난 도움 요청 {reqs.closed.length}개</summary>
          <div className="mt-2 flex flex-col gap-2">
            {reqs.closed.map((r) => (
              <RequestCard key={r.id} r={toRequestView(r, me.id, now)} compact />
            ))}
          </div>
        </details>
      ) : null}
    </section>
  );
  const source = web
    ? "신청 사이트 칸에서"
    : draft?.templateSource?.startsWith("default:") ? `기본 템플릿(${TEMPLATE_LABEL[draft.templateSource.slice(8) as TemplateType] ?? "기본"})` : draft?.formAttachment ? `양식 ‘${draft.formAttachment.fileName}’` : null;

  return (
    <UnsavedProvider>
      {/* 칸·섹션에서도 여는 도움 요청 창. 이전 버전의 칸은 고르지 않는다 */}
      <HelpRequestProvider applicationId={app.id} members={helpers} sections={latest ? sections.map((s) => ({ id: s.id, title: s.title, empty: !s.content.trim() })) : []} today={kstDateString(now)}>
      <ChangesProvider roundId={round?.id ?? null} mine={sinceMine} approval={changedAfter}>
      <DraftPoller active={working} />
      <RequestTarget />
      <Link href={`/announcements/${a.id}`} className="-mb-4 inline-flex w-fit items-center gap-1.5 text-[14px] font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
        공고 상세
      </Link>

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
            <StatusChip status={app.status} />
            {draft ? (
              <span>
                초안 v{draft.version} · {formatKstRelative(draft.createdAt, now)} 만듦{source ? ` · ${source}` : ""}
              </span>
            ) : null}
          </div>
          <h1 className="m-0 text-[24px] leading-[1.35] font-semibold tracking-[-0.02em] md:text-[28px]">{a.title}</h1>
          {draft && sections.length ? (
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <span className="text-ink-2">
                {filled}/{sections.length} {unit} 채움{empty ? ` · 빈 ${unit} ${empty}` : ""}
              </span>
              {checks ? <CheckJump count={checks} orders={checkOrders} /> : null}
              {openComments.length ? <span className="rounded-full bg-[var(--status-review-bg)] px-2.5 py-1 font-semibold text-[var(--status-review-fg)]">열린 코멘트 {openComments.length}개</span> : null}
            </div>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {draft && !latest ? (
            <Link href={`/applications/${app.id}/draft`} className={buttonClass("soft", "md")}>
              최신 버전 보기
            </Link>
          ) : null}
          {draft && latest && !working ? (
            inReview && round ? (
              <RestartDraftButton applicationId={app.id} pending={pendingPeople.length} className={buttonClass("soft", "md")} />
            ) : (
              <StartDraftButton applicationId={app.id} label="초안 새로 만들기" className={buttonClass("soft", "md")} />
            )
          ) : null}
          {draft && sections.length ? <ExportMenu draftId={draft.id} checks={checks} hwp={fill} /> : null}
          {canRequest ? (
            <DraftMenu submit={submit} submitLabel={app.status === "drafting" ? "리뷰 없이 제출" : inReview && phase !== "ready" ? "승인 없이 제출" : null} again={inReview && phase === "ready"} />
          ) : null}
          {reviewing || !canRequest ? null : !inReview ? (
            <ReviewRequestButton applicationId={app.id} label="리뷰 요청하기" className={lead} />
          ) : phase === "ready" ? (
            <SubmitDialog {...submit} className={lead} />
          ) : phase !== "waiting" ? (
            <ReviewRequestButton applicationId={app.id} label={phase === "unassigned" ? "리뷰 요청하기" : "다시 리뷰 요청"} className={lead} />
          ) : null}
          {tracked ? (
            <Link href={`/history/${app.id}`} className={buttonClass("primary", "md")}>
              지원 현황 보기
            </Link>
          ) : null}
        </div>
      </header>

      {steps ? <ReviewSteps steps={steps} /> : null}

      {!draft ? (
        <section className="flex flex-col items-start gap-4 rounded-xl border border-line bg-surface p-8">
          <h2 className="m-0 text-[20px] font-bold">아직 초안이 없어요</h2>
          <p className="m-0 max-w-[560px] text-[15px] leading-[1.7] text-ink-2">
            공고의 첨부 양식을 내려받아 읽고, 섹션마다 회사 프로필과 아이템 카드로 초안을 써요. 프로필에 없는 숫자·실적은 지어내지 않고 <mark className="rounded-[6px] bg-check-bg px-1 text-check-fg">【확인 필요】</mark>로 남겨요.
          </p>
          {!llm ? <p className="m-0 text-[13px] text-ink-3">ANTHROPIC_API_KEY가 없어 지금은 양식만 받고 기본 섹션을 만들어요.</p> : null}
          <StartDraftButton applicationId={app.id} label="초안 만들기" className={buttonClass("primary", "lg")} />
          <p className="m-0 max-w-[560px] text-[13px] leading-[1.6] text-ink-3">
            로그인해야 보이는 온라인 신청서라면, 신청 사이트에서 Kairos 크롬 확장의 ‘이 화면의 칸으로 초안 만들기’로 그 화면의 칸을 가져올 수 있어요.{" "}
            <Link href="/company?tab=extension" className="font-semibold text-accent-text hover:text-accent-hover">
              확장 설치 방법
            </Link>
          </p>
          <div className="mt-2 w-full max-w-[420px] border-t border-line pt-5">{requestPanel}</div>
        </section>
      ) : (
        <div className={`flex flex-col gap-6 xl:grid xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start ${toc ? "min-[87.5rem]:grid-cols-[180px_minmax(0,1fr)_300px]" : ""}`}>
          {/* 왼쪽: 섹션 목차 (넓은 화면만). 양식 채우기는 목차 없이 본문을 넓게 */}
          {toc ? (
            <nav aria-label="섹션 목차" className="sticky top-10 hidden flex-col gap-1 min-[87.5rem]:flex">
              {sections.map((s) => (
                <a key={s.id} href={`#sec-${s.order}`} className="flex items-start gap-2 rounded-md px-2 py-1.5 text-[13px] leading-[1.45] text-ink-2 hover:bg-surface-subtle">
                  <span
                    aria-hidden="true"
                    className={`mt-1.5 size-2 flex-none rounded-full ${s.status === "done" ? "bg-[var(--status-drafting-dot)]" : s.status === "failed" ? "bg-urgent" : s.status === "generating" ? "animate-pulse bg-[var(--status-drafting-dot)]" : "bg-track"}`}
                  />
                  <span className="min-w-0 flex-1">{s.title}</span>
                  {s.needsCheck.length ? <span className="flex-none rounded-full bg-check-bg px-1.5 text-[11px] font-semibold text-check-fg">{s.needsCheck.length}</span> : null}
                </a>
              ))}
            </nav>
          ) : null}

          {/* 가운데: 섹션 */}
          <div className="flex min-w-0 flex-col gap-4">
            <ChangesBar />
            {draft.status === "preparing" ? (
              <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-6" aria-live="polite">
                <span className="text-[15px] font-semibold">첨부 양식을 받아 읽고 있어요</span>
                <span className="text-[13px] text-ink-3">양식에서 써야 할 섹션과 제출 서류를 찾는 중이에요. 1~2분 걸려요.</span>
                <span className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-track">
                  <span className="block h-full w-1/3 animate-pulse rounded-full bg-[var(--status-drafting-dot)]" />
                </span>
              </div>
            ) : null}
            {draft.status === "failed" ? (
              <div role="alert" className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5">
                <p className="m-0 flex items-start gap-2 text-[14px] leading-[1.6] font-semibold text-urgent-text">
                  <AlertCircle size={18} strokeWidth={2.2} aria-hidden="true" className="mt-0.5 flex-none" />
                  초안을 만들지 못했어요. {draft.error ?? "중간에 멈췄어요. 다시 시도해 주세요"}
                </p>
                {latest && !sections.some((x) => x.content.trim() || x.comments.length) ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <RetryDraftButton draftId={draft.id} className={buttonClass("primary", "sm")} />
                    <span className="text-[13px] text-ink-3">같은 버전(v{draft.version})으로 첨부 받기부터 다시 해요.</span>
                  </div>
                ) : latest ? (
                  <span className="text-[13px] text-ink-3">쓴 글은 그대로예요. 아래에서 빈 섹션만 이어서 쓸 수 있어요.</span>
                ) : null}
              </div>
            ) : null}
            {draft.notes.length ? (
              <ul className="m-0 flex list-none flex-col gap-1.5 rounded-xl bg-surface-subtle p-4 text-[13px] leading-[1.6] text-ink-2">
                {draft.notes.map((n) => (
                  <li key={n} className="flex items-start gap-2">
                    <Info size={15} strokeWidth={2.2} aria-hidden="true" className="mt-0.5 flex-none text-ink-3" />
                    {n}
                  </li>
                ))}
              </ul>
            ) : null}
            {llm && !working && missing && sections.length ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-5">
                <span className="text-[14px] text-ink-2">
                  비어 있는 {unit} {missing}개
                </span>
                <GenerateMissingButton draftId={draft.id} label={fill || web ? "빈 칸 채우기" : "빈 섹션 초안 쓰기"} className={buttonClass("soft", "sm")} />
              </div>
            ) : null}
            {web ? (
              <WebFormSheet
                draftId={draft.id}
                fields={sections.flatMap((s) =>
                  isWebMeta(s.field)
                    ? [{ id: s.id, order: s.order, title: s.title, content: s.content, needsCheck: s.needsCheck, status: s.status, error: s.error, limitChars: s.limitChars, generatedBy: s.generatedBy, field: s.field, comments: commentsOf(s) }]
                    : [],
                )}
                meId={me.id}
                working={working}
                live={latest}
              />
            ) : fill ? (
              sections.length ? (
                <FormFillSheet
                  draftId={draft.id}
                  title={draft.formAttachment?.fileName.replace(/^\s*\d+\.\s*/, "").replace(/\.hwp$/i, "").replace(/^\((.+?)\)\s*(.*)$/, "$2 $1") ?? null}
                  fileName={draft.formAttachment?.fileName ?? null}
                  fields={sections.map((s): FillField => ({ id: s.id, order: s.order, title: s.title, content: s.content, needsCheck: s.needsCheck, status: s.status, error: s.error, field: s.field as FillField["field"], comments: commentsOf(s) }))}
                  meId={me.id}
                  working={working}
                  live={latest}
                />
              ) : null
            ) : (
              sections.map((s) => <SectionCard key={s.id} s={s} llm={llm} comments={commentsOf(s)} meId={me.id} live={latest} />)
            )}
          </div>

          {/* 오른쪽: 서류·첨부·평가 기준 */}
          <aside aria-label="제출 준비" className="flex w-full flex-col gap-6 rounded-xl border border-line bg-surface p-5 xl:sticky xl:top-8">
            <section aria-labelledby="now-title" className="flex flex-col gap-3">
              <h2 id="now-title" className="m-0 text-[15px] font-semibold">
                지금
              </h2>
              {latest ? (
                <div className="flex flex-col gap-1">
                  {nowLine ? <p className="m-0 text-[14px] font-semibold text-ink">{nowLine}</p> : null}
                  <p className="m-0 text-[13px] leading-[1.6] text-ink-2">{nowHint({ status: app.status, phase, reviewing, openComments: openComments.length })}</p>
                </div>
              ) : (
                <p className="m-0 text-[13px] leading-[1.6] text-ink-2">이전 버전을 보고 있어요. 리뷰와 제출은 최신 버전에서 해요.</p>
              )}
              <ApprovalChanges titles={changedAfter.map((c) => c.title)} />
              <OwnerSelect applicationId={app.id} ownerId={app.ownerId} members={users.filter((u) => u.id === app.ownerId || !answering.has(u.id))} />
            </section>

            <section aria-labelledby="review-title" className="flex flex-col gap-3 border-t border-line pt-5">
              <h2 id="review-title" className="m-0 text-[15px] font-semibold">
                리뷰{round ? ` · ${round.number}차` : ""}
              </h2>
              {round ? (
                <>
                  <p className="m-0 text-[12px] leading-[1.6] text-ink-3">
                    {personName(round.requestedBy)}님이 {formatKstRelative(round.createdAt, now)} 요청
                    {round.dueAt && pendingPeople.length ? ` · ${dueLabel(round.dueAt, now).label}` : ""}
                    {phase === "outdated" ? " · 이전 초안에서 받은 리뷰" : ""}
                  </p>
                  {round.message ? <p className="m-0 rounded-md bg-surface-subtle px-3 py-2 text-[13px] leading-[1.6] whitespace-pre-wrap text-ink-2">{round.message}</p> : null}
                  <ReviewPanel
                    applicationId={app.id}
                    rows={reviewerRows(round, now)}
                    meId={me.id}
                    active={active}
                    candidates={active && (phase === "waiting" || phase === "stalled") ? users.filter((u) => u.id !== me.id && u.id !== app.ownerId && !answering.has(u.id)) : []}
                    seen={seen}
                    myComments={myComments}
                  />
                </>
              ) : (
                <p className="m-0 text-[13px] leading-[1.6] text-ink-3">아직 리뷰를 요청하지 않았어요.</p>
              )}
              {openComments.length ? (
                <ul aria-label="열린 코멘트" className="m-0 flex list-none flex-col gap-1 p-0">
                  {openComments.slice(0, 6).map(({ sec, c }) => (
                    <li key={c.id}>
                      <a href={`#sec-${sec.order}`} className="flex flex-col rounded-md px-2 py-1.5 hover:bg-surface-subtle">
                        <span className="text-[12px] font-semibold text-ink-3">
                          {sec.title} · {who(c.author)}
                          {c.replies.length ? ` · 답글 ${c.replies.length}개` : ""}
                        </span>
                        <span className="line-clamp-2 text-[13px] leading-[1.5] text-ink-2">{c.body || (c.suggestion !== null ? "수정 제안" : "")}</span>
                      </a>
                    </li>
                  ))}
                  {openComments.length > 6 ? <li className="px-2 text-[12px] text-ink-3">외 {openComments.length - 6}개</li> : null}
                </ul>
              ) : (
                <p className="m-0 text-[13px] text-ink-3">{sections.some((x) => x.comments.length) ? "열린 코멘트가 없어요" : `${unit}마다 코멘트를 달 수 있어요`}</p>
              )}
              {previousOpen.map((p) => (
                <Link key={p.version} href={`/applications/${app.id}/draft?v=${p.version}`} className="text-[13px] font-semibold text-accent hover:underline">
                  v{p.version}에 열린 코멘트 {p.count}개
                </Link>
              ))}
            </section>

            {pastRounds.length ? (
              <div className="border-t border-line pt-5">
                <ReviewHistory rounds={pastRounds} />
              </div>
            ) : null}

            <div className="border-t border-line pt-5">{requestPanel}</div>

            <div className="border-t border-line pt-5">
              <RequiredDocs applicationId={app.id} docs={app.requiredDocs} drafted={draft.status !== "preparing" && draft.status !== "failed"} />
            </div>

            {draft.criteria.length ? (
              <section aria-labelledby="criteria" className="flex flex-col gap-2 border-t border-line pt-5">
                <h2 id="criteria" className="m-0 text-[15px] font-semibold">
                  평가 기준
                </h2>
                <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-[13px] leading-[1.6] text-ink-2">
                  {draft.criteria.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </section>
            ) : null}

            {a.attachments.length ? (
              <section aria-labelledby="files" className="flex flex-col gap-2 border-t border-line pt-5">
                <h2 id="files" className="m-0 text-[15px] font-semibold">
                  첨부파일
                </h2>
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {a.attachments.map((f) => {
                    const chars = (f.parsed as { chars?: number } | null)?.chars;
                    return (
                      <li key={f.id} className="flex items-start gap-2">
                        {f.kind === "form" ? (
                          <FileText size={16} strokeWidth={2} aria-hidden="true" className="mt-0.5 flex-none text-accent" />
                        ) : (
                          <Paperclip size={16} strokeWidth={2} aria-hidden="true" className="mt-0.5 flex-none text-ink-3" />
                        )}
                        <div className="flex min-w-0 flex-1 flex-col">
                          <span className="text-[13px] leading-[1.5] font-semibold break-all">{f.fileName}</span>
                          <span className="text-[12px] leading-[1.5] text-ink-3">
                            {KIND[f.kind]}
                            {f.parseStatus === "parsed" ? ` · 읽음${chars ? ` ${chars.toLocaleString("ko-KR")}자` : ""}` : f.parseStatus === "failed" ? ` · ${f.parseError ?? "읽지 못함"}` : ""}
                          </span>
                        </div>
                        {f.fileKey ? (
                          <a href={`/api/attachments/${f.id}`} aria-label={`${f.fileName} 내려받기`} className="flex-none rounded-full p-1 text-ink-3 hover:bg-surface-subtle hover:text-ink">
                            <Download size={16} strokeWidth={2} aria-hidden="true" />
                          </a>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}

            {activity.items.length ? (
              <div className="border-t border-line pt-5">
                <ActivityLog items={activity.items} more={activity.more} now={now} />
              </div>
            ) : null}

            {app.drafts.length > 1 ? (
              <section aria-labelledby="versions" className="flex flex-col gap-2 border-t border-line pt-5">
                <h2 id="versions" className="m-0 text-[15px] font-semibold">
                  이전 버전
                </h2>
                <div className="flex flex-wrap gap-1.5">
                  {app.drafts.map((d) => (
                    <Link
                      key={d.id}
                      href={`/applications/${app.id}/draft?v=${d.version}`}
                      aria-current={d.version === draft.version ? "page" : undefined}
                      className={`h-8 rounded-full px-3 text-[13px] leading-8 font-semibold ${d.version === draft.version ? "bg-ink-button text-white" : "bg-surface-subtle text-ink-2 hover:bg-surface-sunken"}`}
                    >
                      v{d.version}
                    </Link>
                  ))}
                </div>
              </section>
            ) : null}
          </aside>
        </div>
      )}

      {reviewing && !working ? (
        <ReviewBar requestId={mineReq.id} round={round!.number} due={round!.dueAt ? dueLabel(round!.dueAt, now).label : null} seen={seen} comments={myComments} changed={sinceMine ? sinceMine.changes.length : null}
          delegates={users.filter((u) => u.id !== me.id && u.id !== app.ownerId && !answering.has(u.id)).map((u) => ({ id: u.id, name: personName(u) }))}
        />
      ) : null}
      </ChangesProvider>
      </HelpRequestProvider>
    </UnsavedProvider>
  );
}
