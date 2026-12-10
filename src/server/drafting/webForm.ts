import "server-only";
import type { z } from "zod";
import { prisma } from "@/server/db";
import { llmConfigured, MODELS } from "@/server/llm";
import { activeDraft } from "./run";
import { cancelOpenReviews, lockApplication, lockDraft } from "@/server/reviewState";
import { runInBackground } from "@/server/jobs/background";
import { ExtError } from "@/server/extension/auth";
import { profileValues, siteMappings } from "@/server/extension/service";
import type { ImportBody } from "@/server/extension/schema";
import { planFields } from "@/lib/autofill/plan";
import { groupWebFields, isWebLong } from "@/lib/autofill/webDraft";
import { DRAFT_SECTION_PROMPT_VERSION } from "@/server/prompts/draft-section.v1";
import { FORM_FILL_PROMPT_VERSION } from "@/server/prompts/form-fill.v1";
import type { CurrentUser } from "@/server/auth/sessionLookup";

// 확장의 "이 화면의 칸으로 초안 만들기" (docs/briefs/autofill-extension.md E절)
// - 최신 초안이 web이 아니거나 리뷰 중이면 새 버전, 아니면 같은 초안에 단계를 더한다(같은 칸은 내용을 건드리지 않고 정보만 고침)
// - 회사 정보로 바로 정해지는 칸은 그 값으로(LLM 없이), 사람이 고른 사이트 글은 그 글로 시작, 나머지는 배경 작업이 쓴다

const CLOSED = new Set(["submitted", "result_pass", "result_fail", "withdrawn", "excluded"]);

export async function importWebForm(me: CurrentUser, body: z.infer<typeof ImportBody>): Promise<{ draftId: string; version: number; created: boolean; added: number; pending: number }> {
  const app = await prisma.application.findFirst({ where: { id: body.applicationId, companyId: me.companyId, announcement: { recordOnly: false } }, select: { id: true, status: true } });
  if (!app) throw new ExtError("지원을 찾지 못했어요", 404);
  if (CLOSED.has(app.status)) throw new ExtError("제출했거나 끝난 지원이에요");

  const plan = groupWebFields(body.stepName, body.fields);
  if (!plan.sections.length && !plan.files.length) throw new ExtError("초안으로 가져갈 칸이 없어요");
  const [profile, mappings] = await Promise.all([profileValues(me.companyId), siteMappings(me.companyId, body.host)]);
  // 회사 정보로 정해지는 칸만 미리 채운다 (초안 칸은 아직 없으니 sections는 비움)
  const items = planFields({ fields: body.fields, profile, sections: [], mappings });
  const itemOf = new Map(body.fields.map((f, i) => [f.key, items[i]]));
  const fieldOf = new Map(body.fields.map((f) => [f.key, f]));
  const llm = llmConfigured();

  const result = await prisma.$transaction(async (tx) => {
    await lockApplication(tx, app.id);
    if (await activeDraft(app.id, tx)) throw new ExtError("초안을 만드는 중이에요. 끝난 뒤 다시 해 주세요", 409);
    const latest = await tx.draft.findFirst({
      where: { applicationId: app.id },
      orderBy: { version: "desc" },
      select: { id: true, version: true, templateSource: true, notes: true, sections: { select: { key: true, order: true } } },
    });
    const reuse = latest?.templateSource === "web" && app.status !== "review";
    let draftId: string;
    let version: number;
    let canceled: string[] = [];
    let existing = new Map<string, number>();
    let notes: string[] = [];
    if (reuse && latest) {
      await lockDraft(tx, latest.id);
      draftId = latest.id;
      version = latest.version;
      existing = new Map(latest.sections.map((s) => [s.key, s.order]));
      notes = latest.notes;
    } else {
      const d = await tx.draft.create({ data: { applicationId: app.id, version: (latest?.version ?? 0) + 1, createdById: me.id, status: "preparing", templateSource: "web" } });
      draftId = d.id;
      version = d.version;
      canceled = await cancelOpenReviews(tx, app.id, me.id, "신청 사이트 칸으로 새 초안을 만들어 취소");
    }

    let order = Math.max(-1, ...existing.values()) + 1;
    let added = 0;
    for (const s of plan.sections) {
      if (existing.has(s.key)) {
        await tx.draftSection.updateMany({ where: { draftId, key: s.key }, data: { title: s.title, limitChars: s.limitChars, field: s.field } });
        continue;
      }
      const first = fieldOf.get(s.fieldKeys[0])!;
      const item = itemOf.get(s.fieldKeys[0]);
      const fromSite = first.currentValue?.trim();
      // 회사 프로필·회사 자료(또는 그쪽으로 저장한 연결)로 정해지는 짧은 칸
      const profileHit = !fromSite && item && ["profile", "fact", "mapping"].includes(item.source.kind) && !item.source.target?.startsWith("section:") && !isWebLong(s.field, s.limitChars);
      const data = fromSite
        ? { content: fromSite, status: "done" as const, generatedBy: "human", needsCheck: [] as string[] }
        : profileHit && item.action === "fill" && item.value
          ? { content: item.value, status: "done" as const, generatedBy: "profile", needsCheck: [] }
          : profileHit && item.action === "check"
            ? { content: "", status: "done" as const, generatedBy: "profile", needsCheck: [item.note ?? "값을 확인해 주세요"] }
            : { content: "", status: "empty" as const, generatedBy: null, needsCheck: [] };
      await tx.draftSection.create({ data: { draftId, order: order++, key: s.key, title: s.title, limitChars: s.limitChars, field: s.field, ...data } });
      added++;
    }
    if (plan.files.length) {
      const last = await tx.requiredDoc.findFirst({ where: { applicationId: app.id }, orderBy: { order: "desc" }, select: { order: true } });
      await tx.requiredDoc.createMany({
        data: plan.files.map((f, i) => ({ applicationId: app.id, name: f.name.slice(0, 120), required: f.required, source: "web", note: `${body.stepName}의 파일 칸`, order: (last?.order ?? -1) + 1 + i })),
        skipDuplicates: true,
      });
    }
    const stepNote = [
      `${body.stepName}: 신청 사이트(${body.host})의 칸 ${plan.sections.length}개를 가져왔어요`,
      plan.agreeCount ? `${body.stepName}의 동의 칸 ${plan.agreeCount}개는 초안에 넣지 않았어요. 사이트에서 직접 읽고 체크해 주세요` : null,
    ].filter((x): x is string => !!x);
    const pending = await tx.draftSection.count({ where: { draftId, status: "empty" } });
    await tx.draft.update({
      where: { id: draftId },
      data: {
        templateSource: "web",
        notes: [...notes.filter((n) => !n.startsWith(`${body.stepName}:`) && !n.startsWith(`${body.stepName}의 동의`)), ...stepNote],
        status: pending && llm ? "generating" : "ready",
        model: llm ? MODELS.draft() : null,
        promptVersion: llm ? `${FORM_FILL_PROMPT_VERSION}+${DRAFT_SECTION_PROMPT_VERSION}` : null,
        error: null,
      },
    });
    return { draftId, version, created: !reuse, added, pending, canceled };
  });

  if (result.canceled.length) await runInBackground({ kind: "review-canceled", requestIds: result.canceled, byId: me.id });
  if (result.pending && llm) await runInBackground({ kind: "draft-sections", draftId: result.draftId });
  return { draftId: result.draftId, version: result.version, created: result.created, added: result.added, pending: result.pending };
}
