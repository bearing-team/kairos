import "server-only";
import { prisma } from "@/server/db";
import { draftCounts } from "@/lib/review";
import { draftWork, STALE_MS, type DraftWork } from "@/lib/draftWork";

export async function getDraftPage(applicationId: string, companyId: string, version?: number) {
  const app = await prisma.application.findFirst({
    where: { id: applicationId, companyId },
    select: {
      id: true,
      status: true,
      ownerId: true,
      announcement: {
        select: {
          id: true,
          title: true,
          organization: true,
          applyStart: true,
          applyEnd: true,
          url: true,
          attachments: { orderBy: { fileName: "asc" }, select: { id: true, fileName: true, url: true, kind: true, parseStatus: true, parseError: true, fileKey: true, parsed: true } },
        },
      },
      requiredDocs: { orderBy: [{ order: "asc" }, { createdAt: "asc" }] },
      drafts: { orderBy: { version: "desc" }, select: { id: true, version: true, status: true, createdAt: true } },
    },
  });
  if (!app) return null;
  const pick = version ? app.drafts.find((d) => d.version === version) : app.drafts[0];
  const draft = pick
    ? await prisma.draft.findUnique({
        where: { id: pick.id },
        include: {
          sections: {
            orderBy: { order: "asc" },
            include: {
              // 첫 코멘트와 그 답글. 수를 셀 때 답글은 세지 않는다
              comments: {
                where: { parentId: null },
                orderBy: { createdAt: "asc" },
                include: {
                  author: { select: { id: true, name: true, email: true } },
                  resolvedBy: { select: { name: true, email: true } },
                  appliedBy: { select: { name: true, email: true } },
                  replies: { orderBy: { createdAt: "asc" }, include: { author: { select: { id: true, name: true, email: true } } } },
                },
              },
            },
          },
          formAttachment: { select: { fileName: true } },
          createdBy: { select: { name: true, email: true } },
        },
      })
    : null;
  const now = Date.now();
  const stale = (d: Date) => now - d.getTime() > STALE_MS;
  // 서버가 중간에 꺼져 멈춘 작업은 실패로 보여준다
  // 글이 있으면 그대로 보여 주고 이유만 (빈 섹션 쓰기가 덮어쓰지 않게)
  const sections = draft?.sections.map((s) =>
    s.status === "generating" && stale(s.updatedAt) ? { ...s, status: s.content.trim() ? ("done" as const) : ("failed" as const), error: "중간에 멈췄어요. 다시 써 주세요" } : s,
  );
  const draftStatus = draft && (draft.status === "preparing" || draft.status === "generating") && stale(draft.updatedAt) && !sections?.some((s) => s.status === "generating") ? "failed" : draft?.status;
  return { app, draft: draft ? { ...draft, status: draftStatus!, sections: sections! } : null };
}

/** 상세·홈·보드에서 쓰는 초안 진행 (최신 버전). done은 내용이 있는 칸 */
export async function draftProgress(applicationIds: string[], now = new Date()) {
  if (!applicationIds.length) return new Map<string, { done: number; total: number; empty: number; checks: number; status: string; work: DraftWork }>();
  const drafts = await prisma.draft.findMany({
    where: { applicationId: { in: applicationIds } },
    orderBy: { version: "desc" },
    distinct: ["applicationId"],
    select: { applicationId: true, status: true, updatedAt: true, sections: { select: { content: true, needsCheck: true } } },
  });
  return new Map(
    drafts.map((d) => {
      const { filled, total, empty, checks } = draftCounts(d.sections);
      return [d.applicationId, { done: filled, total, empty, checks, status: d.status, work: draftWork(d, now) }];
    }),
  );
}
