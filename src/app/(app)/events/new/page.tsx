import { Suspense } from "react";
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
      <PageHeader eyebrow="행사" title="행사 추가" />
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
