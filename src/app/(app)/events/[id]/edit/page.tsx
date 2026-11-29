import { Suspense } from "react";
import { notFound } from "next/navigation";
import { EventForm } from "@/components/events/EventForm";
import { PageHeader } from "@/components/layout/PageHeader";
import { kstDateString } from "@/lib/kst";
import { getEvent } from "@/server/events/store";
import { requireUser } from "@/server/session";

export const metadata = { title: "행사 고치기 · Kairos" };

type Params = Promise<{ id: string }>;

export default function EditEventPage({ params }: { params: Params }) {
  return (
    <>
      <PageHeader eyebrow="행사" title="행사 고치기" />
      <Suspense fallback={null}>
        <Edit params={params} />
      </Suspense>
    </>
  );
}

async function Edit({ params }: { params: Params }) {
  const me = await requireUser();
  const { id } = await params;
  const e = await getEvent(me, id);
  if (!e) notFound();
  const day = (d: Date | null) => (d ? kstDateString(d) : "");
  return (
    <EventForm
      key={`${e.id}-${e.version}`}
      target={{ id: e.id, version: e.version }}
      title="행사 정보"
      notes={[]}
      values={{
        title: e.title,
        organizer: e.organizer ?? "",
        startDate: day(e.startDate),
        endDate: day(e.endDate),
        dateText: e.dateText ?? "",
        venue: e.venue ?? "",
        region: e.region ?? "",
        target: e.target ?? "",
        summary: e.summary ?? "",
        url: e.url ?? "",
        checks: e.checks.join("\n"),
        sourceText: "", // 원문은 고치지 않는다
        options: e.options.map((o) => ({ id: o.id, kind: o.kind, label: o.label, applyEnd: day(o.applyEnd), applyText: o.applyText ?? "", applyUrl: o.applyUrl ?? "", note: o.note ?? "" })),
      }}
    />
  );
}
