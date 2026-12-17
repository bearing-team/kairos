import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PageHeaderSkeleton } from "@/components/layout/PageHeader";
import { SignEditor } from "@/components/signing/SignEditor";
import { requireUser } from "@/server/session";
import { editorDoc } from "@/server/signing/docs";

export const metadata = { title: "문서 날인 · Kairos" };

export default function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageHeaderSkeleton />}>
      <Document params={params} />
    </Suspense>
  );
}

async function Document({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  const { id } = await params;
  const doc = await editorDoc(me, id);
  if (!doc) notFound();
  return <SignEditor doc={doc} />;
}
