import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader, PageHeaderSkeleton } from "@/components/layout/PageHeader";
import { NoticePreview } from "@/components/tracking/NoticePreview";
import { buttonClass } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatusChip } from "@/components/ui/StatusChip";
import { kstDateString } from "@/lib/kst";
import { STEP_STATE_LABEL } from "@/lib/tracking";
import { requireUser } from "@/server/session";
import { listNotices } from "@/server/tracking/store";

export const metadata = { title: "결과 안내문 · Kairos" };

export default function NoticesPage() {
  return (
    <Suspense fallback={<PageHeaderSkeleton />}>
      <Notices />
    </Suspense>
  );
}

async function Notices() {
  const me = await requireUser();
  const notices = await listNotices(me);
  return (
    <>
      <Link href="/history" className="-mb-4 inline-flex w-fit items-center gap-1.5 text-[14px] font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
        지원 현황
      </Link>
      <PageHeader eyebrow="결과 안내문" title={notices.length ? `받은 결과 안내문이 ${notices.length}개 있어요` : "받은 결과 안내문을 모아 봐요"} />
      {notices.length ? (
        <ul className="m-0 grid list-none grid-cols-1 gap-5 p-0 sm:grid-cols-2 xl:grid-cols-3">
          {notices.map(({ application: a, ...f }) => (
            <li key={f.id} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-surface">
              <NoticePreview file={f} className="h-44 border-b border-line" />
              <div className="flex flex-1 flex-col items-start gap-2 p-5">
                <StatusChip status={a.status} />
                <Link href={`/history/${a.id}`} className="max-w-full text-[16px] leading-[1.45] font-bold break-words hover:text-accent">
                  {a.announcement.title}
                </Link>
                <span className="max-w-full text-[13px] leading-[1.5] break-words text-ink-3">
                  {[
                    a.announcement.organization ?? a.announcement.executingOrg,
                    f.step ? `${f.step.label} ${STEP_STATE_LABEL[f.step.state]}` : "최종 결과",
                    f.uploadedAt ? `${kstDateString(f.uploadedAt).replaceAll("-", ".")} 올림` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          title="아직 보관한 안내문이 없어요"
          description="지원 상세의 ‘결과 안내문’에 올리면 여기에 모여요."
          action={
            <Link href="/history?tab=all" className={buttonClass("soft", "md")}>
              지원 고르기
            </Link>
          }
        />
      )}
    </>
  );
}
