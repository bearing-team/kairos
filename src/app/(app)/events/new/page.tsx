import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AddEvent } from "@/components/events/AddEvent";
import { ImportEvents } from "@/components/events/ImportEvents";
import { PageHeader } from "@/components/layout/PageHeader";
import { LinkTabs } from "@/components/ui/LinkTabs";
import { requireUser } from "@/server/session";

export const metadata = { title: "행사 추가 · Kairos" };

type SP = Promise<{ type?: string }>;

export default function NewEventPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <Link href="/events" className="-mb-4 inline-flex w-fit items-center gap-1 text-[13px] font-semibold text-ink-3 hover:text-ink">
        <ArrowLeft size={14} strokeWidth={2.2} aria-hidden="true" />
        행사
      </Link>
      <PageHeader eyebrow="주소나 안내문을 넣으면 일정과 참가 방식을 정리해요" title="행사 추가" />
      <Suspense fallback={null}>
        <Guarded searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Guarded({ searchParams }: { searchParams: SP }) {
  await requireUser();
  const type = (await searchParams).type === "list" ? "list" : "one";
  return (
    <>
      <LinkTabs
        label="추가 방법"
        current={type}
        items={[
          { key: "one", label: "행사 하나", href: "/events/new" },
          { key: "list", label: "행사 모음", href: "/events/new?type=list" },
        ]}
      />
      {type === "list" ? <ImportEvents /> : <AddEvent />}
    </>
  );
}
