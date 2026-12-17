import { Suspense } from "react";
import Link from "next/link";
import { PageHeader, PageHeaderSkeleton } from "@/components/layout/PageHeader";
import { DocUpload } from "@/components/signing/DocUpload";
import { LinkTabs } from "@/components/ui/LinkTabs";
import { SignDocStatusChip } from "@/components/ui/StatusChip";
import { formatKstRelative } from "@/lib/format";
import { MARK_LABEL } from "@/lib/signing";
import { requireUser } from "@/server/session";
import { listDocs, type DocListItem } from "@/server/signing/docs";

export const metadata = { title: "문서 관리 · Kairos" };

type DocTab = "all" | "draft" | "signed";
const TABS: { key: DocTab; label: string }[] = [
  { key: "all", label: "전체" },
  { key: "draft", label: "날인 전" },
  { key: "signed", label: "날인 완료" },
];

export default function DocumentsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  return (
    <Suspense fallback={<PageHeaderSkeleton />}>
      <Documents searchParams={searchParams} />
    </Suspense>
  );
}

function markLabel(m: DocListItem["marks"][number]) {
  if (m.kind === "corp_seal") return MARK_LABEL.corp_seal;
  return m.mine ? `내 ${MARK_LABEL[m.kind]}` : `${m.ownerName ?? "구성원"} ${MARK_LABEL[m.kind]}`;
}

async function Documents({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const me = await requireUser();
  const { tab: raw } = await searchParams;
  const tab: DocTab = TABS.some((t) => t.key === raw) ? (raw as DocTab) : "all";
  const docs = await listDocs(me);
  const count = { all: docs.length, draft: docs.filter((d) => d.status === "draft").length, signed: docs.filter((d) => d.status === "signed").length };
  const shown = tab === "all" ? docs : docs.filter((d) => d.status === tab);
  const now = new Date();

  return (
    <>
      <PageHeader eyebrow="서명·도장이 필요한 PDF를 올리고, 원하는 곳에 찍어요" title="문서 관리" />
      <DocUpload />
      {docs.length ? (
        <>
          <LinkTabs label="문서 상태" current={tab} items={TABS.map((t) => ({ key: t.key, label: `${t.label} ${count[t.key]}`, href: t.key === "all" ? "/documents" : `/documents?tab=${t.key}` }))} />
          <section aria-label="문서 목록" className="overflow-hidden rounded-xl border border-line bg-surface">
            {shown.length ? (
              <ul className="m-0 list-none p-0">
                {shown.map((d) => (
                  <li key={d.id} className="border-b border-line last:border-b-0">
                    <Link href={`/documents/${d.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 hover:bg-row-hover">
                      <span aria-hidden="true" className="flex h-12 w-10 flex-none items-end justify-center rounded-md border border-line bg-surface-subtle pb-1.5 text-[10px] font-bold text-urgent-text">
                        PDF
                      </span>
                      <span className="flex min-w-0 flex-[1_1_280px] flex-col">
                        <span className="truncate text-[16px] leading-[1.45] font-bold text-ink">{d.fileName}</span>
                        <span className="text-[13px] text-ink-3">
                          {d.createdByName ?? "구성원"} · {d.signedAt ? `${formatKstRelative(d.signedAt, now)} 날인` : `${formatKstRelative(d.uploadedAt, now)} 올림`}
                          {d.pageCount ? ` · ${d.pageCount}쪽` : ""}
                        </span>
                      </span>
                      <span className="flex flex-[0_1_240px] flex-wrap gap-1.5">
                        {d.marks.length ? (
                          d.marks.map((m) => (
                            <span key={`${m.kind}-${m.ownerName}`} className="inline-flex h-6 items-center rounded-full bg-chip px-2.5 text-[12px] font-semibold text-ink-2">
                              {markLabel(m)}
                            </span>
                          ))
                        ) : (
                          <span className="text-[13px] text-ink-3">아직 없음</span>
                        )}
                      </span>
                      <SignDocStatusChip status={d.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0 px-5 py-8 text-[14px] text-ink-3">{tab === "draft" ? "날인할 문서가 없어요" : "날인을 마친 문서가 없어요"}</p>
            )}
          </section>
        </>
      ) : (
        <p className="m-0 text-[14px] leading-[1.7] text-ink-3">
          아직 올린 문서가 없어요. 서명·도장은{" "}
          <Link href="/company?tab=signs" className="font-semibold text-ink underline-offset-2 hover:underline">
            회사 프로필 → 서명·도장
          </Link>
          에서 먼저 넣어 두세요.
        </p>
      )}
    </>
  );
}
