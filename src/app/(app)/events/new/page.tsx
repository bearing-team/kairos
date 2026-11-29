import { Suspense } from "react";
import { AddEvent } from "@/components/events/AddEvent";
import { PageHeader } from "@/components/layout/PageHeader";
import { requireUser } from "@/server/session";

export const metadata = { title: "행사 추가 · Kairos" };

export default function NewEventPage() {
  return (
    <>
      <PageHeader eyebrow="행사" title="행사 추가" />
      <Suspense fallback={null}>
        <Guarded />
      </Suspense>
    </>
  );
}

async function Guarded() {
  await requireUser();
  return <AddEvent />;
}
