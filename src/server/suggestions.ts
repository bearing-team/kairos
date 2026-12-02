// 수정 제안 적용 (GitHub의 suggested changes). 화면 액션은 draft-actions.ts의 applySuggestion
import { prisma } from "@/server/db";
import { lockDraft } from "@/server/reviewState";
import { extractChecks } from "@/lib/needsCheck";
import { STALE_MS } from "@/lib/draftWork";
import type { CurrentUser } from "@/server/auth/sessionLookup";

export type ApplyResult = { ok: true } | { ok: false; message: string; current?: string };

const normalize = (v: string) => v.replace(/\r\n/g, "\n");

/**
 * 같은 회사면 누구나 적용한다. expected = 적용하는 사람이 화면에서 본 지금 본문.
 * 그 사이 바뀌었으면 적용하지 않고 지금 본문을 돌려준다. 본문 저장과 같게 초안 행을 잠근 뒤 코멘트를 잠근다 (보지 않은 내용이 승인되지 않게)
 */
export async function applySuggestionFor(user: CurrentUser, commentId: string, expected: string): Promise<ApplyResult> {
  const where = { id: commentId, parentId: null, section: { draft: { application: { companyId: user.companyId } } } };
  const target = await prisma.reviewComment.findFirst({ where, select: { section: { select: { draftId: true, draft: { select: { applicationId: true, templateSource: true } } } } } });
  if (!target) return { ok: false, message: "코멘트를 찾지 못했어요. 지워졌을 수 있어요" };
  const { draftId, draft } = target.section;
  return prisma.$transaction(async (tx): Promise<ApplyResult> => {
    await lockDraft(tx, draftId);
    await tx.$queryRaw`SELECT id FROM "ReviewComment" WHERE id = ${commentId} FOR UPDATE`;
    const c = await tx.reviewComment.findFirst({ where, select: { id: true, sectionId: true, suggestion: true, appliedAt: true, resolvedAt: true } });
    if (!c || c.suggestion === null) return { ok: false, message: "제안을 찾지 못했어요" };
    if (c.appliedAt) return { ok: false, message: "이미 적용한 제안이에요" };
    const latest = await tx.draft.findFirst({ where: { applicationId: draft.applicationId }, orderBy: { version: "desc" }, select: { id: true } });
    if (latest?.id !== draftId) return { ok: false, message: "이전 버전의 제안이에요. 최신 버전에서 고쳐 주세요" };
    const s = await tx.draftSection.findUniqueOrThrow({ where: { id: c.sectionId }, select: { status: true, updatedAt: true, content: true } });
    if (s.status === "generating" && Date.now() - s.updatedAt.getTime() < STALE_MS) return { ok: false, message: "AI가 이 칸을 쓰는 중이에요. 끝나면 적용해 주세요" };
    if (normalize(expected) !== s.content) return { ok: false, message: "제안한 뒤 이 칸이 바뀌었어요. 지금 글과 비교해 보고 다시 적용해 주세요", current: s.content };
    const content = c.suggestion;
    await tx.draftSection.update({
      where: { id: c.sectionId },
      // 양식 칸은 saveFormFields, 섹션은 saveSection과 같은 값으로
      data:
        draft.templateSource === "fill"
          ? { content, needsCheck: content ? [] : ["비어 있어요"], generatedBy: "human", status: "done", error: null }
          : { content, needsCheck: extractChecks(content), generatedBy: "human", status: content ? "done" : "empty", error: null },
    });
    const now = new Date();
    await tx.reviewComment.update({ where: { id: c.id }, data: { appliedAt: now, appliedById: user.id, ...(c.resolvedAt ? {} : { resolvedAt: now, resolvedById: user.id }) } });
    return { ok: true };
  });
}
