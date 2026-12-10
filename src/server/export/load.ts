import "server-only";
import { prisma } from "@/server/db";
import { kstDateString } from "@/lib/kst";
import type { ExportDoc } from "./format";
import { isWebMeta } from "@/lib/autofill/webDraft";

export async function loadExportDoc(draftId: string, companyId: string): Promise<(ExportDoc & { applicationId: string }) | null> {
  const d = await prisma.draft.findFirst({
    where: { id: draftId, application: { companyId } },
    select: {
      version: true,
      applicationId: true,
      sections: { orderBy: { order: "asc" }, select: { title: true, content: true, field: true } },
      application: { select: { company: { select: { name: true } }, announcement: { select: { title: true } } } },
    },
  });
  if (!d) return null;
  return {
    applicationId: d.applicationId,
    title: d.application.announcement.title,
    company: d.application.company.name,
    version: d.version,
    date: kstDateString(new Date()),
    // 신청 사이트 칸 초안은 "단계 · 칸" 제목으로 (단계 → 칸 → 값)
    sections: d.sections.map((s) => ({ title: isWebMeta(s.field) ? `${s.field.step} · ${s.title}` : s.title, content: s.content })),
  };
}
