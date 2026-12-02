import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { PageHeader, PageHeaderSkeleton } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { buttonClass } from "@/components/ui/Button";
import { InterestedCard } from "@/components/interested/InterestedCard";
import { ClearExpired } from "@/components/interested/ClearExpired";
import { BUCKETS } from "@/lib/interested";
import { kstYmd } from "@/lib/kst";
import { requireUser } from "@/server/session";
import { listInterested, type InterestedItem } from "@/server/interested";

export const metadata = { title: "관심 공고 · Kairos" };

export default function InterestedPage() {
  return (
    <Suspense fallback={<Skeleton />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  await connection();
  const me = await requireUser();
  const now = new Date();
  const { groups, truncated, members, unsorted } = await listInterested(me, now);
  const active = groups.closing.length + groups.open.length + groups.upcoming.length;
  const closed = groups.closed;

  const startTriage = unsorted.first ? (
    <Link href={`/announcements/${unsorted.first}`} className={buttonClass("soft", "md")}>
      분류 전 공고 {unsorted.count}건 보기
    </Link>
  ) : null;

  return (
    <>
      <PageHeader
        eyebrow={groups.closing.length ? `D-7 안에 마감하는 공고가 ${groups.closing.length}건 있어요` : "지원할지 정할 공고예요"}
        title={`관심 공고 ${active.toLocaleString("ko-KR")}건`}
        actions={active ? startTriage : null}
      />

      {active ? (
        <p className="-mt-4 m-0 max-w-[720px] text-[14px] leading-[1.7] text-ink-3">
          지원하기로 정했으면 <strong className="font-semibold text-ink-2">초안 만들기</strong>를 눌러 주세요. 첨부 양식을 받아 초안을 쓰고{" "}
          <Link href="/board" className="font-semibold text-accent hover:text-accent-hover">
            초안·리뷰 보드
          </Link>
          의 초안 작성으로 옮겨요. 담당자를 미리 정해 두면 그 사람이 초안을 맡아요.
        </p>
      ) : (
        <EmptyState
          title={closed.length ? "지금 지원할 수 있는 관심 공고가 없어요" : "아직 관심 공고가 없어요"}
          description={
            unsorted.first
              ? "분류 전 공고를 하나씩 열어 보고 관심을 골라 주세요. 고른 공고가 여기 모여요."
              : "분류할 공고도 없어요. 전체 공고에서 다른 공고를 찾아보거나, 공고 관리하기에서 새 공고를 가져와 주세요."
          }
          action={
            unsorted.first ? (
              <Link href={`/announcements/${unsorted.first}`} className={buttonClass("primary", "md")}>
                분류 시작
              </Link>
            ) : (
              <Link href="/announcements" className={buttonClass("soft", "md")}>
                전체 공고 보기
              </Link>
            )
          }
        />
      )}

      {BUCKETS.filter((b) => b.key !== "closed" && groups[b.key].length).map((b) => (
        <section key={b.key} aria-labelledby={`bucket-${b.key}`} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 id={`bucket-${b.key}`} className="m-0 text-[20px] font-bold">
              {b.title} <span className="text-ink-3">{groups[b.key].length}</span>
            </h2>
            <p className="m-0 text-[13px] text-ink-3">{b.hint}</p>
          </div>
          <ul className="m-0 flex list-none flex-col gap-4 p-0">
            {groups[b.key].map((item) => (
              <InterestedCard key={item.id} item={item} members={members} now={now} />
            ))}
          </ul>
        </section>
      ))}

      {closed.length ? <Expired items={closed} /> : null}

      {truncated ? <p className="m-0 text-center text-[13px] text-ink-3">관심 공고가 많아 최근에 고른 200건만 보여요. 지난 것은 정리해 주세요.</p> : null}
    </>
  );
}

const md = (d: Date) => {
  const { month, day } = kstYmd(d);
  return `${String(month).padStart(2, "0")}.${String(day).padStart(2, "0")}`;
};

/** 마감 지난 관심 공고: 낸 것은 지원 현황에 기록, 아니면 정리(제외) */
function Expired({ items }: { items: InterestedItem[] }) {
  const b = BUCKETS.find((x) => x.key === "closed")!;
  return (
    <section aria-labelledby="bucket-closed" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="bucket-closed" className="m-0 text-[20px] font-bold">
            {b.title} <span className="text-ink-3">{items.length}</span>
          </h2>
          <p className="m-0 text-[13px] text-ink-3">{b.hint}</p>
        </div>
        {items.length > 1 ? <ClearExpired ids={items.map((i) => i.id)} label={`${items.length}건 모두 정리하기`} className={buttonClass("soft", "sm")} /> : null}
      </div>
      <ul className="m-0 list-none overflow-hidden rounded-xl border border-line bg-surface p-0">
        {items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-5 py-4 last:border-b-0 md:px-6">
            <div className="flex min-w-0 flex-1 basis-[240px] flex-col gap-0.5">
              <Link href={`/announcements/${item.announcementId}`} className="text-[15px] leading-[1.45] font-semibold text-ink-2 [overflow-wrap:anywhere] hover:text-accent">
                {item.title}
              </Link>
              <span className="text-[13px] text-ink-3">
                {item.applyEnd ? `${md(item.applyEnd)} 마감` : "마감"}
                {item.t.phase === "closed" ? ` · ${item.t.daysAgo}일 지남` : ""}
                {item.meta[0] ? ` · ${item.meta[0]}` : ""}
              </span>
            </div>
            <div className="flex items-start gap-1">
              <Link href={`/history/new?pick=${item.id}`} className="flex h-9 items-center rounded-full px-3 text-[13px] font-semibold text-accent hover:bg-accent-soft">
                이미 냈어요
              </Link>
              <ClearExpired ids={[item.id]} label="정리하기" className="h-9 rounded-full px-3 text-[13px] font-semibold text-ink-2 hover:bg-surface-subtle hover:text-ink" />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Skeleton() {
  return (
    <>
      <PageHeaderSkeleton />
      <ul aria-hidden="true" className="m-0 flex list-none flex-col gap-4 p-0">
        {[0, 1, 2].map((i) => (
          <li key={i} className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-6">
            <div className="flex items-center gap-5">
              <span className="size-12 flex-none animate-pulse rounded-lg bg-track" />
              <div className="flex flex-1 flex-col gap-2">
                <span className="h-5 w-3/4 animate-pulse rounded-full bg-track" />
                <span className="h-4 w-1/2 animate-pulse rounded-full bg-track" />
              </div>
            </div>
            <span className="h-4 w-full animate-pulse rounded-full bg-track" />
            <span className="h-4 w-2/3 animate-pulse rounded-full bg-track" />
          </li>
        ))}
      </ul>
    </>
  );
}
