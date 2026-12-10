import "server-only";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { prisma } from "@/server/db";
import { getLlm, llmConfigured, MODELS } from "@/server/llm";
import { ExtError } from "./auth";
import type { MappingBody, PlanBody } from "./schema";
import { planFields, planTargets, unresolvedFields, type PlanSection } from "@/lib/autofill/plan";
import { labelKey, type ProfileValues } from "@/lib/autofill/profileKeys";
import type { MapTarget, PlanItem, PlanTarget } from "@/lib/autofill/types";
import { kstDateString } from "@/lib/kst";
import { WEB_FIELD_MAP_SYSTEM, WebFieldMapSchema, webFieldMapUserMessage } from "@/server/prompts/web-field-map.v1";
import type { CurrentUser } from "@/server/auth/sessionLookup";

// 확장 API의 데이터 읽기·쓰기. 모두 me.companyId로 제한한다

const OPEN = ["applying", "drafting", "review"] as const;
const bareHost = (h: string) => h.toLowerCase().replace(/^www\./, "");
function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return bareHost(new URL(url).host);
  } catch {
    return null;
  }
}

export async function extensionMe(me: CurrentUser) {
  const company = await prisma.company.findUniqueOrThrow({ where: { id: me.companyId }, select: { name: true } });
  return { user: { name: me.name, email: me.email }, company: { name: company.name } };
}

/** 패널의 지원 고르기: 진행 중인 지원, 이 사이트가 신청 페이지인 공고를 먼저 */
export async function extensionApplications(me: CurrentUser, host: string) {
  const rows = await prisma.application.findMany({
    where: { companyId: me.companyId, status: { in: [...OPEN] }, announcement: { recordOnly: false } },
    orderBy: { updatedAt: "desc" },
    take: 40,
    select: {
      id: true,
      status: true,
      announcement: { select: { title: true, applyUrl: true, url: true, applyEnd: true } },
      drafts: { orderBy: { version: "desc" }, take: 1, select: { id: true, version: true, templateSource: true, status: true, _count: { select: { sections: true } } } },
    },
  });
  const h = bareHost(host);
  return {
    applications: rows
      .map((r) => {
        const d = r.drafts[0];
        return {
          id: r.id,
          title: r.announcement.title,
          status: r.status,
          applyEnd: r.announcement.applyEnd ? kstDateString(r.announcement.applyEnd) : null,
          sameSite: hostOf(r.announcement.applyUrl) === h || hostOf(r.announcement.url) === h,
          draft: d ? { id: d.id, version: d.version, web: d.templateSource === "web", sections: d._count.sections, status: d.status } : null,
        };
      })
      .sort((a, b) => Number(b.sameSite) - Number(a.sameSite)),
  };
}

export async function profileValues(companyId: string): Promise<ProfileValues> {
  const [c, facts] = await Promise.all([
    prisma.company.findUniqueOrThrow({ where: { id: companyId } }),
    prisma.companyFact.findMany({ where: { companyId }, orderBy: { createdAt: "asc" }, select: { label: true, value: true } }),
  ]);
  return {
    companyName: c.name,
    ceoName: c.ceoName,
    address: c.address,
    region: c.region,
    foundedAt: c.foundedAt ? kstDateString(c.foundedAt) : null,
    headcount: c.headcount,
    industry: c.industryLabel,
    description: c.description,
    contactName: c.contactName,
    contactDept: c.contactDept,
    contactTitle: c.contactTitle,
    contactPhone: c.contactPhone,
    contactTel: c.contactTel,
    contactEmail: c.contactEmail,
    facts,
  };
}

export async function siteMappings(companyId: string, host: string): Promise<Record<string, MapTarget>> {
  const rows = await prisma.webFormMap.findMany({ where: { companyId, host: bareHost(host) }, select: { labelKey: true, target: true } });
  return Object.fromEntries(rows.map((r) => [r.labelKey, r.target]));
}

/** 고른 지원의 최신 초안 칸 (내 회사 것만) */
async function draftSections(companyId: string, applicationId: string | null) {
  if (!applicationId) return { draft: null, sections: [] as PlanSection[] };
  const app = await prisma.application.findFirst({
    where: { id: applicationId, companyId },
    select: { drafts: { orderBy: { version: "desc" }, take: 1, select: { id: true, version: true, templateSource: true, sections: { orderBy: { order: "asc" }, select: { title: true, content: true } } } } },
  });
  if (!app) throw new ExtError("지원을 찾지 못했어요", 404);
  const d = app.drafts[0];
  return { draft: d ? { id: d.id, version: d.version, web: d.templateSource === "web" } : null, sections: d?.sections ?? [] };
}

/** 규칙·연결·초안으로 못 정한 칸만 LLM에 대상 번호를 묻는다. 실패하면 그냥 확인 필요로 둔다 */
async function llmTargets(fields: Parameters<typeof webFieldMapUserMessage>[0], targets: PlanTarget[]): Promise<Record<string, MapTarget>> {
  if (!fields.length || !targets.length || !llmConfigured()) return {};
  try {
    const res = await getLlm().messages.parse({
      model: MODELS.extract(),
      max_tokens: 4000,
      output_config: { effort: "low", format: zodOutputFormat(WebFieldMapSchema) },
      system: WEB_FIELD_MAP_SYSTEM,
      messages: [{ role: "user", content: webFieldMapUserMessage(fields, targets) }],
    });
    const out: Record<string, MapTarget> = {};
    for (const f of res.parsed_output?.fields ?? []) {
      const t = targets[f.target - 1];
      if (t && fields.some((x) => x.key === f.key)) out[f.key] = t.value;
    }
    return out;
  } catch (e) {
    console.error("[ext] 칸 연결 LLM 실패", e);
    return {};
  }
}

export async function extensionPlan(me: CurrentUser, body: z.infer<typeof PlanBody>): Promise<{ items: PlanItem[]; targets: PlanTarget[]; draft: { id: string; version: number; web: boolean } | null }> {
  const [profile, mappings, { draft, sections }] = await Promise.all([profileValues(me.companyId), siteMappings(me.companyId, body.host), draftSections(me.companyId, body.applicationId)]);
  const input = { fields: body.fields, profile, sections, mappings };
  const targets = planTargets(profile, sections);
  let items = planFields(input);
  const unresolved = unresolvedFields(input, items);
  if (unresolved.length) {
    const llm = await llmTargets(unresolved, targets);
    if (Object.keys(llm).length) items = planFields({ ...input, llm });
  }
  return { items, targets, draft };
}

export async function saveMapping(me: CurrentUser, body: z.infer<typeof MappingBody>) {
  const host = bareHost(body.host);
  const key = labelKey(body.label);
  if (!key) throw new ExtError("칸 이름이 비어 있어요");
  await prisma.webFormMap.upsert({
    where: { companyId_host_labelKey: { companyId: me.companyId, host, labelKey: key } },
    create: { companyId: me.companyId, host, labelKey: key, label: body.label.slice(0, 200), target: body.target, updatedById: me.id },
    update: { label: body.label.slice(0, 200), target: body.target, updatedById: me.id },
  });
  return { ok: true };
}
