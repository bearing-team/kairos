import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PageHeader, PageHeaderSkeleton } from "@/components/layout/PageHeader";
import { ItemCardForm } from "@/components/company/ItemCardForm";
import { deleteItemCard } from "@/app/(app)/company/actions";
import { ConfirmDelete } from "@/components/company/ConfirmDelete";
import { formatKstRelative } from "@/lib/format";
import { prisma } from "@/server/db";
import { requireUser } from "@/server/session";

export default function EditItemPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageHeaderSkeleton />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  const { id } = await params;
  const item = await prisma.itemCard.findFirst({ where: { id, companyId: me.companyId } }); // 내 회사 아이템만
  if (!item) notFound();
  return (
    <>
      <PageHeader
        eyebrow={`회사 프로필 · 아이템 카드 · ${formatKstRelative(item.updatedAt, new Date())} 고침`}
        title={item.name}
        actions={
          <ConfirmDelete
            action={deleteItemCard.bind(null, item.id)}
            confirm={`'${item.name}' 아이템 카드를 지울까요? 지우면 앞으로의 점수·초안에 이 아이템 내용이 쓰이지 않고, 되돌릴 수 없어요.`}
            className="h-11 px-4 text-[14px] font-semibold text-ink-3 hover:text-urgent-text disabled:opacity-45"
          >
            아이템 지우기
          </ConfirmDelete>
        }
      />
      <ItemCardForm
        id={item.id}
        values={{
          name: item.name,
          problem: item.problem ?? "",
          solution: item.solution ?? "",
          customer: item.customer ?? "",
          differentiation: item.differentiation ?? "",
          traction: item.traction ?? "",
          links: item.links.join("\n"),
        }}
      />
    </>
  );
}
