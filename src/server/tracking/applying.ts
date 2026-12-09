import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { kstDateString } from "@/lib/kst";
import { PRE_SUBMIT, TRACKED } from "@/lib/transitions";
import { transition } from "@/server/applications";
import { prisma } from "@/server/db";
import { draftProgress } from "@/server/drafts";
import type { CurrentUser } from "@/server/session";
import { normalizeTitle } from "@/server/sources/text";
import { NOT_FOUND, type TrackingResult } from "./store";

// 지원 중(직접 신청) 화면: 목록·상세·새로 등록·준비할 것·신청 정보. 모두 내 회사 것만 (docs/briefs/applying.md)
// 준비할 것은 초안 화면의 제출 서류(RequiredDoc)와 같은 행이다. 제출하면 지원 현황의 제출 서류로 이어진다

const isKnown = (e: unknown, code: string) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === code;
const docOrder = [{ order: "asc" }, { createdAt: "asc" }] satisfies Prisma.RequiredDocOrderByWithRelationInput[];

// ── 조회 ─────────────────────────────

/** 지원 현황 "지원 중" 탭: 지원 중 + 초안 작성 중 + 리뷰 중, 마감 빠른 순(날짜 없으면 뒤) */
export async function listPreSubmit(me: CurrentUser, q: string) {
  const text = q ? { contains: q, mode: "insensitive" as const } : null;
  const rows = await prisma.application.findMany({
    where: {
      companyId: me.companyId,
      status: { in: PRE_SUBMIT },
      ...(text
        ? {
            announcement: {
              OR: [{ title: text }, { organization: text }, { executingOrg: text }],
            },
          }
        : {}),
    },
    orderBy: [{ announcement: { applyEnd: { sort: "asc", nulls: "last" } } }, { statusChangedAt: "desc" }],
    take: 100,
    select: {
      id: true,
      status: true,
      ownerId: true,
      announcement: {
        select: {
          title: true,
          organization: true,
          executingOrg: true,
          applyStart: true,
          applyEnd: true,
        },
      },
      requiredDocs: { select: { status: true } },
    },
  });
  const drafts = await draftProgress(rows.filter((r) => r.status !== "applying").map((r) => r.id));
  return rows.map((r) => ({ ...r, draft: drafts.get(r.id) ?? null }));
}
export type PreSubmitRow = Awaited<ReturnType<typeof listPreSubmit>>[number];

/** 탭 숫자용. 검색과 상관없이 전부 */
export function countPreSubmit(me: CurrentUser) {
  return prisma.application.count({
    where: { companyId: me.companyId, status: { in: PRE_SUBMIT } },
  });
}

export function getApplying(me: CurrentUser, id: string) {
  return prisma.application.findFirst({
    where: { id, companyId: me.companyId, status: "applying" },
    include: {
      announcement: {
        select: {
          id: true,
          title: true,
          organization: true,
          executingOrg: true,
          url: true,
          applyUrl: true,
          applyStart: true,
          applyEnd: true,
          recordOnly: true,
        },
      },
      requiredDocs: { orderBy: docOrder },
      events: {
        orderBy: { createdAt: "desc" },
        take: 30,
        include: { user: { select: { name: true, email: true } } },
      },
      trackingLogs: {
        orderBy: { createdAt: "desc" },
        take: 100,
        include: { user: { select: { name: true, email: true } } },
      },
    },
  });
}
export type ApplyingDetail = NonNullable<Awaited<ReturnType<typeof getApplying>>>;

/** 지원 중으로 바꿀 수 있는 공고 찾기 (제출 전·지원 중이 아닌 것). 마감됐거나 제외한 공고도 나온다 */
export function searchStartable(me: CurrentUser, q: string) {
  return prisma.application.findMany({
    where: {
      companyId: me.companyId,
      status: { notIn: [...TRACKED, "applying", "review"] },
      announcement: {
        duplicateOfId: null,
        recordOnly: false,
        OR: [{ title: { contains: q, mode: "insensitive" } }, { organization: { contains: q, mode: "insensitive" } }, { executingOrg: { contains: q, mode: "insensitive" } }],
      },
    },
    orderBy: [{ announcement: { applyEnd: { sort: "desc", nulls: "last" } } }, { createdAt: "desc" }],
    take: 20,
    select: {
      id: true,
      status: true,
      announcement: {
        select: { title: true, organization: true, applyEnd: true },
      },
    },
  });
}

export function getStartable(me: CurrentUser, id: string) {
  return prisma.application.findFirst({
    where: {
      id,
      companyId: me.companyId,
      status: { notIn: [...TRACKED, "applying", "review"] },
    },
    select: {
      id: true,
      announcement: {
        select: { title: true, organization: true, applyEnd: true },
      },
    },
  });
}

// ── 지원 중으로 ─────────────────────────────

const STARTED = "직접 신청하는 중";

/** 있는 공고를 지원 중으로. 담당자가 없으면 바꾼 사람 */
export async function startApplying(me: CurrentUser, id: string, submitMethod: string | null): Promise<TrackingResult> {
  const app = await prisma.application.findFirst({
    where: { id, companyId: me.companyId },
    select: { status: true, ownerId: true },
  });
  if (!app) return NOT_FOUND;
  if (app.status === "applying") return { ok: false, message: "이미 지원 중인 공고예요", existingId: id };
  const r = await transition(id, "applying", {
    userId: me.id,
    companyId: me.companyId,
    expectFrom: app.status,
    reason: STARTED,
  });
  if (!r.ok) return r;
  if (!app.ownerId || submitMethod) {
    await prisma.application.update({
      where: { id },
      data: {
        ...(app.ownerId ? {} : { ownerId: me.id }),
        ...(submitMethod ? { submitMethod } : {}),
      },
    });
  }
  return { ok: true, id };
}

export type NewApplyingInput = {
  title: string;
  organization: string;
  url: string | null;
  applyEnd: Date | null;
  submitMethod: string | null;
};

/**
 * Kairos에 없는 공고를 지원 중으로. 같은 주소의 공고가 있으면 그걸 지원 중으로 바꾸고,
 * 없으면 기록용 공고(recordOnly: 목록·규칙 검사·점수에서 빠짐)를 만든다
 */
export async function startApplyingNew(me: CurrentUser, input: NewApplyingInput): Promise<TrackingResult> {
  if (input.url) {
    const found = await prisma.announcement.findFirst({
      where: {
        recordOnly: false,
        OR: [{ url: input.url }, { applyUrl: input.url }, { source: "manual", externalId: input.url }],
      },
      select: { id: true, duplicateOfId: true },
    });
    if (found) {
      const app = await prisma.application.findFirst({
        where: {
          announcementId: found.duplicateOfId ?? found.id,
          companyId: me.companyId,
        },
        select: { id: true },
      });
      return app
        ? startApplying(me, app.id, input.submitMethod)
        : {
            ok: false,
            message: "이 주소의 공고가 아직 규칙 검사 전이에요. 잠시 뒤 다시 해 주세요",
          };
    }
  }

  // 같은 공고명·기관을 두 번 넣으면 (source, externalId)가 겹쳐서 막힌다
  const key = [me.companyId, normalizeTitle(input.title), input.organization.normalize("NFKC").replace(/\s+/g, ""), "applying"].join("|");
  const hash = createHash("sha256").update(key).digest("hex").slice(0, 32);
  const externalId = `applying:${hash}`;
  try {
    const id = await prisma.$transaction(async (tx) => {
      const a = await tx.announcement.create({
        data: {
          title: input.title,
          organization: input.organization,
          url: input.url,
          applyUrl: input.url,
          applyEnd: input.applyEnd,
          source: "manual",
          externalId,
          dedupeKey: externalId,
          contentHash: hash,
          recordOnly: true,
          hashtags: [],
          raw: { recordOnly: true, applying: true },
        },
        select: { id: true },
      });
      await tx.match.create({
        data: {
          announcementId: a.id,
          companyId: me.companyId,
          hardFilterPassed: true,
          filterNotes: [],
          scoreStatus: "skipped",
        },
      });
      const app = await tx.application.create({
        data: {
          announcementId: a.id,
          companyId: me.companyId,
          status: "applying",
          ownerId: me.id,
          submitMethod: input.submitMethod,
        },
        select: { id: true },
      });
      await tx.applicationEvent.create({
        data: {
          applicationId: app.id,
          to: "applying",
          reason: STARTED,
          userId: me.id,
        },
      });
      return app.id;
    });
    return { ok: true, id };
  } catch (e) {
    if (!isKnown(e, "P2002")) throw e;
    const app = await prisma.application.findFirst({
      where: {
        companyId: me.companyId,
        announcement: { source: "manual", externalId },
      },
      select: { id: true },
    });
    return {
      ok: false,
      message: "같은 공고명·기관으로 넣은 지원이 이미 있어요",
      existingId: app?.id,
    };
  }
}

// ── 준비할 것 ─────────────────────────────

/** 지원 중인 내 회사 지원 */
async function applyingApp(me: CurrentUser, id: string) {
  return prisma.application.findFirst({
    where: { id, companyId: me.companyId, status: "applying" },
    select: { id: true },
  });
}
async function myDoc(me: CurrentUser, docId: string) {
  return prisma.requiredDoc.findFirst({
    where: {
      id: docId,
      application: { companyId: me.companyId, status: "applying" },
    },
    select: {
      id: true,
      name: true,
      status: true,
      applicationId: true,
      assigneeId: true,
    },
  });
}
async function isMember(me: CurrentUser, userId: string) {
  return (
    (await prisma.user.count({
      where: {
        id: userId,
        companyId: me.companyId,
        passwordHash: { not: null },
      },
    })) > 0
  );
}
const log = (applicationId: string, userId: string, text: string) =>
  prisma.trackingLog.create({
    data: { applicationId, kind: "change", text, userId },
  });

const MAX_ITEMS = 40;

export async function addPrepItem(me: CurrentUser, id: string, name: string): Promise<TrackingResult> {
  const app = await applyingApp(me, id);
  if (!app) return NOT_FOUND;
  const order = await prisma.requiredDoc.count({
    where: { applicationId: id },
  });
  if (order >= MAX_ITEMS)
    return {
      ok: false,
      message: `준비할 것은 ${MAX_ITEMS}개까지 넣을 수 있어요`,
    };
  try {
    await prisma.requiredDoc.create({
      data: { applicationId: id, name, source: "manual", order },
    });
  } catch (e) {
    if (isKnown(e, "P2002")) return { ok: false, message: "이미 있는 항목이에요" };
    throw e;
  }
  return { ok: true, id };
}

export async function setPrepReady(me: CurrentUser, docId: string, ready: boolean): Promise<TrackingResult> {
  const doc = await myDoc(me, docId);
  if (!doc) return NOT_FOUND;
  if ((doc.status === "ready") === ready) return { ok: true, id: doc.applicationId };
  await prisma.$transaction([
    prisma.requiredDoc.update({
      where: { id: docId },
      data: ready ? { status: "ready", readyAt: new Date(), readyById: me.id } : { status: "missing", readyAt: null, readyById: null },
    }),
    log(doc.applicationId, me.id, ready ? `${doc.name} 준비됨` : `${doc.name} 준비 취소`),
  ]);
  return { ok: true, id: doc.applicationId };
}

export async function setPrepAssignee(me: CurrentUser, docId: string, assigneeId: string | null): Promise<TrackingResult> {
  const doc = await myDoc(me, docId);
  if (!doc) return NOT_FOUND;
  if (assigneeId && !(await isMember(me, assigneeId))) return { ok: false, message: "같은 회사 구성원만 고를 수 있어요" };
  await prisma.requiredDoc.update({
    where: { id: docId },
    data: { assigneeId },
  });
  return { ok: true, id: doc.applicationId };
}

/** 공고에서 읽은 항목(source=announcement)은 지우지 않고 "해당 없음"으로 둔다 */
export async function removePrepItem(me: CurrentUser, docId: string): Promise<TrackingResult> {
  const doc = await prisma.requiredDoc.findFirst({
    where: {
      id: docId,
      application: { companyId: me.companyId, status: "applying" },
    },
    select: {
      applicationId: true,
      source: true,
      name: true,
      _count: { select: { files: true } },
    },
  });
  if (!doc) return NOT_FOUND;
  if (doc.source !== "manual" || doc._count.files) {
    await prisma.requiredDoc.update({
      where: { id: docId },
      data: { status: "na", readyAt: null, readyById: null },
    });
  } else {
    await prisma.requiredDoc.delete({ where: { id: docId } });
  }
  return { ok: true, id: doc.applicationId };
}

/** 해당 없음 → 다시 준비할 것으로 */
export async function restorePrepItem(me: CurrentUser, docId: string): Promise<TrackingResult> {
  const doc = await myDoc(me, docId);
  if (!doc) return NOT_FOUND;
  await prisma.requiredDoc.update({
    where: { id: docId },
    data: { status: "missing" },
  });
  return { ok: true, id: doc.applicationId };
}

// ── 신청 정보 ─────────────────────────────

export type ApplyInfoInput = {
  submitMethod: string | null;
  agencyContact: string | null;
  ownerId: string | null;
  applyEnd?: Date | null;
  url?: string | null;
};

/** 신청 방법·문의처·담당. 직접 넣은 공고(recordOnly)는 마감일·신청 주소도 고친다 */
export async function saveApplyInfo(me: CurrentUser, id: string, input: ApplyInfoInput): Promise<TrackingResult> {
  const app = await prisma.application.findFirst({
    where: { id, companyId: me.companyId, status: "applying" },
    select: {
      id: true,
      submitMethod: true,
      agencyContact: true,
      ownerId: true,
      announcement: {
        select: { id: true, recordOnly: true, applyEnd: true, url: true },
      },
    },
  });
  if (!app) return NOT_FOUND;
  if (input.ownerId && !(await isMember(me, input.ownerId)))
    return {
      ok: false,
      message: "입력값을 확인해 주세요",
      errors: { ownerId: "같은 회사 구성원만 고를 수 있어요" },
    };
  const changes: string[] = [];
  if ((app.submitMethod ?? null) !== input.submitMethod) changes.push("신청 방법");
  if ((app.agencyContact ?? null) !== input.agencyContact) changes.push("문의처");
  if ((app.ownerId ?? null) !== input.ownerId) changes.push("담당");
  const own = app.announcement.recordOnly;
  const endChanged = own && input.applyEnd !== undefined && (app.announcement.applyEnd?.getTime() ?? null) !== (input.applyEnd?.getTime() ?? null);
  const urlChanged = own && input.url !== undefined && (app.announcement.url ?? null) !== input.url;
  if (endChanged) changes.push(`마감일 ${input.applyEnd ? kstDateString(input.applyEnd).replaceAll("-", ".") : "비움"}`);
  if (urlChanged) changes.push("신청 페이지");
  if (!changes.length) return { ok: true, id };
  await prisma.$transaction([
    prisma.application.update({
      where: { id },
      data: {
        submitMethod: input.submitMethod,
        agencyContact: input.agencyContact,
        ownerId: input.ownerId,
      },
    }),
    ...(endChanged || urlChanged
      ? [
          prisma.announcement.update({
            where: { id: app.announcement.id },
            data: {
              ...(endChanged ? { applyEnd: input.applyEnd } : {}),
              ...(urlChanged ? { url: input.url, applyUrl: input.url } : {}),
            },
          }),
        ]
      : []),
    log(id, me.id, `신청 정보 고침: ${changes.join(", ")}`),
  ]);
  return { ok: true, id };
}
