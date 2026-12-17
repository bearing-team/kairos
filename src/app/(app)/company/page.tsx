import { Suspense } from "react";
import Link from "next/link";
import { ExternalLink, Plus } from "lucide-react";
import { PageHeader, PageHeaderSkeleton } from "@/components/layout/PageHeader";
import { LinkTabs } from "@/components/ui/LinkTabs";
import { buttonClass } from "@/components/ui/Button";
import { CompanyForm } from "@/components/company/CompanyForm";
import { ExclusionRules } from "@/components/company/ExclusionRules";
import { prisma } from "@/server/db";
import { companyOf } from "@/server/company";
import { requireUser } from "@/server/session";
import { buildDeadlineAlerts, buildDigest, buildDueReminders, buildEventAlerts, buildTrackingAlerts, recentNotifications } from "@/server/notify/run";
import { slackConfigured, webhookUrl } from "@/server/notify/slack";
import { SendNowButton } from "@/components/company/NotifyPanel";
import { SlackPreview } from "@/components/company/SlackPreview";
import { formatKstRelative } from "@/lib/format";
import { KeyButton } from "@/components/settings/KeyButton";
import { KEY_INFO, keyViews } from "@/server/keyViews";
import { SECRET_NAMES } from "@/server/secrets";
import { companyMembers } from "@/server/requests";
import { logout } from "@/app/login/actions";
import { Avatar } from "@/components/ui/Avatar";
import { MyProfileForm } from "@/components/company/MyProfileForm";
import { CompanyFacts } from "@/components/company/CompanyFacts";
import { ProfileCompleteness } from "@/components/company/ProfileCompleteness";
import { profileCompleteness } from "@/lib/companyProfile";
import { ExtensionSettings } from "@/components/extension/ExtensionSettings";
import { SignSettings } from "@/components/signing/SignSettings";

type Tab = "basic" | "items" | "facts" | "rules" | "members" | "signs" | "notify" | "keys" | "extension";
const TABS: { key: Tab; label: string }[] = [
  { key: "basic", label: "기본 정보" },
  { key: "items", label: "아이템 카드" },
  { key: "facts", label: "실적·재무" },
  { key: "rules", label: "제외 규칙" },
  { key: "members", label: "구성원" },
  { key: "signs", label: "서명·도장" },
  { key: "notify", label: "Slack 알림" },
  { key: "keys", label: "연결 키" },
  { key: "extension", label: "확장 프로그램" },
];

export default function CompanyPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  return (
    <Suspense fallback={<PageHeaderSkeleton />}>
      <CompanyContent searchParams={searchParams} />
    </Suspense>
  );
}

async function CompanyContent({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const me = await requireUser();
  const { tab: rawTab } = await searchParams;
  const tab: Tab = TABS.some((t) => t.key === rawTab) ? (rawTab as Tab) : "basic";
  // 탭 개수와 완성도에 필요한 것만 한 번에 (DB가 멀어서 Promise.all)
  const [company, cards, factKinds, ruleCount] = await Promise.all([
    companyOf(me.companyId),
    prisma.itemCard.findMany({ where: { companyId: me.companyId }, select: { traction: true } }),
    prisma.companyFact.findMany({ where: { companyId: me.companyId }, select: { kind: true } }),
    prisma.exclusionRule.count({ where: { companyId: me.companyId } }),
  ]);
  const counts: Partial<Record<Tab, number>> = { items: cards.length, facts: factKinds.length, rules: ruleCount };

  return (
    <>
      <PageHeader
        eyebrow="매칭과 초안은 이 정보를 기준으로 만들어져요"
        title="회사 프로필"
        actions={
          tab === "items" ? (
            <Link href="/company/items/new" className={buttonClass("primary", "md", "w-full md:w-auto")}>
              <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
              아이템 추가하기
            </Link>
          ) : undefined
        }
      />
      <LinkTabs
        label="회사 프로필 탭"
        current={tab}
        items={TABS.map((t) => ({ key: t.key, label: counts[t.key] ? `${t.label} ${counts[t.key]}` : t.label, href: `/company?tab=${t.key}` }))}
      />

      {tab === "basic" ? (
        <ProfileCompleteness data={profileCompleteness({ ...company, itemCards: cards, factKinds: factKinds.map((f) => f.kind) })} />
      ) : null}

      {tab === "basic" ? (
        <CompanyForm
          values={{
            name: company.name,
            industryLabel: company.industryLabel ?? "",
            foundedAt: company.foundedAt
              ? new Date(company.foundedAt.getTime() + 9 * 3600e3).toISOString().slice(0, 10)
              : "",
            region: company.region ?? "",
            bizType: company.bizType ?? "",
            ksicCodes: company.ksicCodes.join(", "),
            certifications: company.certifications.join(", "),
            headcount: company.headcount?.toString() ?? "",
            revenueBand: company.revenueBand ?? "",
            ceoBirthYear: company.ceoBirthYear?.toString() ?? "",
            description: company.description ?? "",
            address: company.address ?? "",
            ceoName: company.ceoName ?? "",
            contactName: company.contactName ?? "",
            contactDept: company.contactDept ?? "",
            contactTitle: company.contactTitle ?? "",
            contactPhone: company.contactPhone ?? "",
            contactTel: company.contactTel ?? "",
            contactEmail: company.contactEmail ?? "",
          }}
        />
      ) : null}

      {tab === "items" ? <ItemCards companyId={company.id} /> : null}

      {tab === "facts" ? <FactsTab companyId={company.id} /> : null}

      {tab === "rules" ? (
        <ExclusionRules
          rules={await prisma.exclusionRule.findMany({
            where: { companyId: company.id },
            orderBy: { createdAt: "asc" },
            select: { id: true, kind: true, value: true, note: true },
          })}
        />
      ) : null}

      {tab === "members" ? <Members meId={me.id} companyId={me.companyId} companyName={company.name} /> : null}

      {tab === "signs" ? <SignSettings me={me} /> : null}

      {tab === "notify" ? <NotifySettings /> : null}

      {tab === "keys" ? <KeySettings /> : null}

      {tab === "extension" ? <ExtensionSettings userId={me.id} companyId={me.companyId} /> : null}
    </>
  );
}

async function NotifySettings() {
  const now = new Date();
  const [digest, deadline, tracking, due, events, log] = await Promise.all([
    buildDigest(now),
    buildDeadlineAlerts(now),
    buildTrackingAlerts(now),
    buildDueReminders(now),
    buildEventAlerts(now),
    recentNotifications(10),
  ]);
  const w = webhookUrl();
  const configured = slackConfigured();
  const card = "flex flex-col gap-4 rounded-xl border border-line bg-surface p-6";
  return (
    <div className="flex flex-col gap-5">
      {!configured ? (
        <p role="status" className="m-0 rounded-lg bg-[var(--status-review-bg)] px-4 py-3 text-[13px] text-urgent-text">
          {"error" in w ? w.error : ""} · Slack에서 Incoming Webhook을 만들고{" "}
          <Link href="/company?tab=keys" className="font-semibold underline underline-offset-2">
            연결 키
          </Link>
          에 주소를 넣어 주세요
        </p>
      ) : null}

      <section aria-labelledby="digest" className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="digest" className="m-0 text-[17px] font-bold">
              주간 다이제스트
            </h2>
            <p className="m-0 text-[13px] text-ink-3">매주 월요일 오전 9시 · 이번 주에 챙길 공고(7일 안 마감 또는 적합도 85 이상)의 링크·공고명·마감일, 7일 안의 지원 일정, 다음 주까지 신청이 끝나는 검토 전 행사</p>
          </div>
          <SendNowButton kind="digest" label="지금 보내기" variant="primary" disabled={!configured} />
        </div>
        <SlackPreview text={digest.text} />
      </section>

      <section aria-labelledby="deadline" className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="deadline" className="m-0 text-[17px] font-bold">
              마감 알림
            </h2>
            <p className="m-0 text-[13px] text-ink-3">매일 오전 9시 5분 · 초안 작성 중·리뷰 중인 공고의 마감 D-7, D-3, D-1 (구간마다 한 번)</p>
          </div>
          <SendNowButton kind="deadline" label="오늘 알림 보내기" variant="soft" disabled={!configured || deadline.due.length === 0} />
        </div>
        {deadline.due.length ? (
          <SlackPreview text={deadline.text} />
        ) : (
          <p className="m-0 rounded-lg bg-surface-subtle p-4 text-[14px] text-ink-3">오늘 보낼 마감 알림이 없어요.</p>
        )}
      </section>

      <section aria-labelledby="tracking" className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="tracking" className="m-0 text-[17px] font-bold">
              지원 일정 알림
            </h2>
            <p className="m-0 text-[13px] text-ink-3">매일 오전 9시 6분 · 발표·협약 등 일정의 D-7, D-3, D-1과 결과 발표 당일·3일 뒤 · 참석자나 담당자 멘션</p>
          </div>
          <SendNowButton kind="tracking" label="오늘 알림 보내기" variant="soft" disabled={!configured || tracking.due.length === 0} />
        </div>
        {tracking.due.length ? (
          <SlackPreview text={tracking.text} mentions={tracking.mentions} />
        ) : (
          <p className="m-0 rounded-lg bg-surface-subtle p-4 text-[14px] text-ink-3">오늘 보낼 지원 일정 알림이 없어요.</p>
        )}
      </section>

      <section aria-labelledby="due" className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="due" className="m-0 text-[17px] font-bold">
              요청 기한 알림
            </h2>
            <p className="m-0 text-[13px] text-ink-3">매일 오전 9시 5분 · 받은 리뷰와 도움 요청의 기한 하루 전·당일·하루 지났을 때 (사람마다 하루 한 번)</p>
          </div>
          <SendNowButton kind="due" label="오늘 알림 보내기" variant="soft" disabled={!configured || due.due.length === 0} />
        </div>
        {due.due.length ? (
          <SlackPreview text={due.text} mentions={due.mentions} />
        ) : (
          <p className="m-0 rounded-lg bg-surface-subtle p-4 text-[14px] text-ink-3">오늘 보낼 요청 기한 알림이 없어요.</p>
        )}
      </section>

      <section aria-labelledby="event-alerts" className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="event-alerts" className="m-0 text-[17px] font-bold">
              행사 알림
            </h2>
            <p className="m-0 text-[13px] text-ink-3">매일 오전 9시 7분 · 검토 전·갈 예정 행사의 신청 마감 D-3, D-1, 갈 행사 전날, 끝난 뒤 다녀왔는지 확인 · 갈 사람 멘션</p>
          </div>
          <SendNowButton kind="events" label="오늘 알림 보내기" variant="soft" disabled={!configured || events.due.length === 0} />
        </div>
        {events.due.length ? (
          <SlackPreview text={events.text} mentions={events.mentions} />
        ) : (
          <p className="m-0 rounded-lg bg-surface-subtle p-4 text-[14px] text-ink-3">오늘 보낼 행사 알림이 없어요.</p>
        )}
      </section>

      {log.length === 0 ? (
        <section aria-labelledby="sent-log" className={card}>
          <h2 id="sent-log" className="m-0 text-[17px] font-bold">
            보낸 기록
          </h2>
          <p className="m-0 text-[14px] text-ink-3">아직 보낸 알림이 없어요. 보내면 성공·실패가 여기 남아요.</p>
        </section>
      ) : null}

      {log.length ? (
        <section aria-labelledby="sent-log" className={card}>
          <h2 id="sent-log" className="m-0 text-[17px] font-bold">
            보낸 기록
          </h2>
          <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[13px]">
            {log.map((n) => (
              <li key={n.id} className="flex flex-wrap gap-x-2 text-ink-2">
                <span className="text-ink-3">{formatKstRelative(n.createdAt, now)}</span>
                <span>
                  {{ digest: "주간 다이제스트", deadline: "마감 알림", review: "리뷰 요청", request: "구성원 요청", tracking: "지원 일정 알림", event: "행사 알림" }[n.kind]} {n.itemCount}건{n.manual ? " (수동)" : ""}
                </span>
                <span className={n.ok ? "text-ink-3" : "text-urgent-text"}>{n.ok ? "보냄" : `실패 · ${n.error}`}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** 같은 회사 구성원. 가입할 때 소속 회사를 넣은 사람들. 내 줄에서 이름·Slack 멤버 ID를 고친다 */
async function Members({ meId, companyId, companyName }: { meId: string; companyId: string; companyName: string }) {
  const now = new Date();
  const members = await companyMembers(companyId);
  const me = members.find((m) => m.id === meId);
  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="members-title" className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-6">
        <div className="flex flex-col gap-1">
          <h2 id="members-title" className="m-0 text-[17px] font-bold">
            {companyName} 구성원 {members.length}명
          </h2>
          <p className="m-0 text-[13px] leading-[1.6] text-ink-3">회원가입할 때 소속 회사를 ‘{companyName}’로 넣으면 여기에 들어와요. 구성원끼리 초안 화면에서 작성·보강·리뷰를 요청할 수 있어요.</p>
        </div>
        <ul className="m-0 flex list-none flex-col p-0">
          {members.map((m) => (
            <li key={m.id} className="flex items-center gap-3 border-b border-line py-3 last:border-b-0">
              <Avatar name={m.name} email={m.email} size={32} />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="text-[14px] font-semibold text-ink">
                  {m.name ?? m.email}
                  {m.id === meId ? <span className="ml-1.5 text-[12px] font-medium text-ink-3">나</span> : null}
                </span>
                <span className="truncate text-[12px] text-ink-3">{m.email}</span>
              </div>
              <span className="hidden text-[12px] text-ink-3 md:inline">{m.slackUserId ? "Slack 멘션 연결됨" : "Slack 멘션 없음"}</span>
              <span className="text-[12px] text-ink-3">{formatKstRelative(m.createdAt, now)} 가입</span>
            </li>
          ))}
        </ul>
      </section>
      {me ? (
        <section aria-labelledby="me-title" className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 id="me-title" className="m-0 text-[17px] font-bold">
                내 정보
              </h2>
              <p className="m-0 text-[13px] text-ink-3">{me.email}</p>
            </div>
            <form action={logout}>
              <button type="submit" className={buttonClass("soft", "sm")}>
                로그아웃
              </button>
            </form>
          </div>
          <MyProfileForm name={me.name ?? ""} slackUserId={me.slackUserId ?? ""} />
        </section>
      ) : null}
    </div>
  );
}

/** 연결 키: .env가 먼저, 없으면 여기서 넣어 DB에 암호화 (src/server/secrets.ts) */
async function KeySettings() {
  const now = new Date();
  const { statuses, views } = await keyViews();
  return (
    <div className="flex flex-col gap-3">
      <ul className="m-0 list-none rounded-xl border border-line bg-surface p-0">
        {SECRET_NAMES.map((name) => {
          const s = statuses[name];
          const info = KEY_INFO[name];
          return (
            <li key={name} className="flex flex-col gap-3 border-b border-line px-5 py-4 last:border-b-0 md:flex-row md:items-center md:justify-between md:px-6">
              <div className="flex min-w-0 flex-col gap-1">
                <span className="text-[15px] font-semibold text-ink">{info.label}</span>
                <span className="text-[13px] text-ink-3">{info.use}</span>
                <span className="text-[13px]">
                  {s.broken ? (
                    <span className="text-urgent-text">저장된 키를 읽지 못했어요 (AUTH_SECRET이 바뀜). 다시 넣어 주세요</span>
                  ) : s.source === "none" ? (
                    <span className="text-ink-3">
                      없음 ·{" "}
                      <a href={info.whereUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:text-accent-hover">
                        {info.where}
                        <ExternalLink size={12} strokeWidth={2} aria-hidden="true" />
                        <span className="sr-only">(새 창)</span>
                      </a>
                      에서 받아요
                    </span>
                  ) : (
                    <span className="text-ink-2">
                      <span className="font-semibold tracking-[0.08em]">••••{s.last4}</span>
                      {s.source === "env" ? " · .env에서 읽어요" : s.updatedAt ? ` · ${formatKstRelative(s.updatedAt, now)} 저장` : ""}
                    </span>
                  )}
                </span>
              </div>
              <div className="flex flex-none justify-end">
                <KeyButton k={views[name]} />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="m-0 px-2 text-[13px] leading-[1.6] text-ink-3">
        키는 저장하기 전에 실제로 한 번 확인하고, 서버 DB에 암호화해서 둬요. 화면에는 끝 4자리만 보여요. .env에 같은 키가 있으면 .env가 먼저예요.
      </p>
    </div>
  );
}

async function ItemCards({ companyId }: { companyId: string }) {
  const items = await prisma.itemCard.findMany({ where: { companyId }, orderBy: { createdAt: "asc" } });
  if (items.length === 0) {
    return (
      <section className="flex flex-col items-start gap-4 rounded-xl border border-line bg-surface p-6 md:p-8">
        <div className="flex flex-col gap-1">
          <h2 className="m-0 text-[20px] leading-[1.4] font-bold">아이템 카드가 아직 없어요</h2>
          <p className="m-0 text-[14px] leading-[1.7] text-ink-3">
            제품별 문제·해결·고객·차별점을 적어 두면 공고 매칭과 초안에 그대로 쓰여요.
          </p>
        </div>
        <Link href="/company/items/new" className={buttonClass("soft", "sm")}>
          아이템 추가하기
        </Link>
      </section>
    );
  }
  const preview: { key: "problem" | "solution" | "customer" | "differentiation" | "traction"; label: string }[] = [
    { key: "problem", label: "문제" },
    { key: "solution", label: "해결" },
    { key: "customer", label: "고객" },
    { key: "differentiation", label: "차별점" },
    { key: "traction", label: "성과" },
  ];
  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
      {items.map((it) => (
        <Link
          key={it.id}
          href={`/company/items/${it.id}`}
          className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-6 transition-colors duration-[120ms] hover:bg-row-hover"
        >
          <h2 className="m-0 text-[17px] leading-[1.45] font-bold">{it.name}</h2>
          <dl className="m-0 grid grid-cols-[56px_1fr] gap-x-3 gap-y-2 text-[13px] leading-[1.6]">
            {preview.map((p) => (
              <div key={p.key} className="contents">
                <dt className="font-semibold text-ink-3">{p.label}</dt>
                <dd className={`m-0 line-clamp-2 ${it[p.key] ? "text-ink-2" : "text-ink-3"}`}>{it[p.key] ?? "비어 있어요"}</dd>
              </div>
            ))}
          </dl>
        </Link>
      ))}
    </div>
  );
}

async function FactsTab({ companyId }: { companyId: string }) {
  const now = new Date();
  const facts = await prisma.companyFact.findMany({
    where: { companyId },
    orderBy: { createdAt: "asc" },
    select: { id: true, kind: true, label: true, value: true, asOf: true, note: true, updatedAt: true },
  });
  return <CompanyFacts facts={facts.map(({ updatedAt, ...f }) => ({ ...f, updatedText: `${formatKstRelative(updatedAt, now)} 고침` }))} />;
}
