import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { ancestors, checkSubmissionFile, fileExt, groupFiles, restoreConflicts } from "@/lib/submissionFiles";
import { TRACKED } from "@/lib/transitions";
import { prisma } from "@/server/db";
import { newSubmissionKey, putSubmission, submissionsOnS3, submissionStored, submissionUploadUrl } from "@/server/drafting/storage";
import { exportFileName, toDocx } from "@/server/export/format";
import { draftToHwp } from "@/server/export/hwp";
import { loadExportDoc } from "@/server/export/load";
import type { CurrentUser } from "@/server/session";
import { edit, NOT_FOUND, refuse, Refused, type TrackingResult } from "./store";

// 제출 파일은 여기서만 바꾼다. 모두 내 회사의 제출한 지원만.
// 올리기: startUpload(행 만들기 + 올릴 주소) → 브라우저가 올림 → finishUpload(저장된 내용 확인 + 어디에 낸 파일인지)
// 결과 안내문(result_notice)은 기관에서 받은 파일이다. 올리는 방법만 같고, 제출본·제출 서류·다시 낸 파일로 다루지 않는다
// 저장된 파일은 바꾸거나 지우지 않는다. 어느 파일도 점수·초안용 LLM에 보내지 않는다

const MAX_FILES = 100;
const NO_FILE = "파일을 찾지 못했어요. 새로고침해 주세요";

/** 사람이 올리는 파일 */
export const UPLOAD_ORIGINS = ["submitted", "result_notice"] as const;
export type UploadOrigin = (typeof UPLOAD_ORIGINS)[number];
const uploadable = { in: [...UPLOAD_ORIGINS] };

export type FileInfo = { fileName: string; size: number; sha256: string };
export type FilePlace = { stepId: string | null; requiredDocId: string | null };
export type UploadTarget = { ok: true; fileId: string; url: string; headers: Record<string, string> } | { ok: false; message: string };

/** 경로가 섞인 이름은 마지막 부분만, 제어 문자는 빼고 */
const cleanName = (name: string) => (name.split(/[\\/]/).pop() ?? "").replace(/\p{Cc}/gu, "").normalize("NFC").trim();

export async function startUpload(me: CurrentUser, applicationId: string, origin: UploadOrigin, info: FileInfo): Promise<UploadTarget> {
  const fileName = cleanName(info.fileName);
  const bad = checkSubmissionFile(fileName, info.size);
  if (bad) return { ok: false, message: bad };
  const app = await prisma.application.findFirst({
    where: { id: applicationId, companyId: me.companyId, status: { in: TRACKED } },
    select: { _count: { select: { files: { where: { uploadedAt: { not: null } } } } } },
  });
  if (!app) return { ok: false, message: "지원을 찾지 못했어요" };
  if (app._count.files >= MAX_FILES) return { ok: false, message: `파일은 지원마다 ${MAX_FILES}개까지 보관할 수 있어요` };

  const fileKey = newSubmissionKey(fileExt(fileName));
  const file = await prisma.submissionFile.create({
    data: { applicationId, origin, fileName, fileKey, size: info.size, sha256: info.sha256, uploadedById: me.id },
    select: { id: true },
  });
  const target = submissionsOnS3() ? await submissionUploadUrl(fileKey, info.sha256) : { url: `/api/submission-files/${file.id}`, headers: {} };
  return { ok: true, fileId: file.id, ...target };
}

/** 내가 올리는 중인 파일 (로컬 저장소로 받을 때) */
export function pendingUpload(me: CurrentUser, fileId: string) {
  return prisma.submissionFile.findFirst({
    where: { id: fileId, origin: uploadable, uploadedAt: null, uploadedById: me.id, application: { companyId: me.companyId, status: { in: TRACKED } } },
    select: { fileKey: true, size: true, sha256: true },
  });
}

/** 받을 파일. 같은 회사 것만 (목록에서 뺀 파일도 받아서 확인할 수 있다) */
export function storedFile(me: CurrentUser, fileId: string) {
  return prisma.submissionFile.findFirst({
    where: { id: fileId, uploadedAt: { not: null }, application: { companyId: me.companyId } },
    select: { fileName: true, fileKey: true },
  });
}

const versionSelect = { id: true, replacesId: true, removedAt: true, origin: true, fileName: true, stepId: true, requiredDocId: true } satisfies Prisma.SubmissionFileSelect;
const uploadedFiles = (tx: Prisma.TransactionClient, applicationId: string) =>
  tx.submissionFile.findMany({ where: { applicationId, uploadedAt: { not: null } }, orderBy: { uploadedAt: "asc" }, select: versionSelect });

/** 지원 행을 잠근다 (edit()과 같은 행이라 단계 삭제·파일 수정과 겹치지 않는다). 추가만 하므로 version은 보지도 올리지도 않는다 */
async function lockTracked(tx: Prisma.TransactionClient, me: CurrentUser, applicationId: string) {
  await tx.$queryRaw`SELECT id FROM "Application" WHERE id = ${applicationId} AND "companyId" = ${me.companyId} FOR UPDATE`;
  const app = await tx.application.findFirst({ where: { id: applicationId, companyId: me.companyId, status: { in: TRACKED } }, select: { id: true } });
  if (!app) throw new Refused(NOT_FOUND);
}

/** 같은 지원의 단계·체크리스트인지 */
async function checkPlace(tx: Prisma.TransactionClient, applicationId: string, place: FilePlace) {
  if (place.stepId && !(await tx.applicationStep.count({ where: { id: place.stepId, applicationId } }))) refuse("입력값을 확인해 주세요", { stepId: "이 지원의 단계를 골라 주세요" });
  if (place.requiredDocId && !(await tx.requiredDoc.count({ where: { id: place.requiredDocId, applicationId } }))) refuse("입력값을 확인해 주세요", { requiredDocId: "이 지원의 제출 서류를 골라 주세요" });
}

async function guarded(fn: () => Promise<TrackingResult>): Promise<TrackingResult> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Refused) return e.result;
    throw e;
  }
}

/** 저장된 내용을 확인하고 목록에 넣는다. replacesId가 있으면 그 파일의 자리(단계·서류)를 그대로 이어받는다 */
export async function finishUpload(me: CurrentUser, fileId: string, place: FilePlace, replacesId: string | null): Promise<TrackingResult> {
  const file = await prisma.submissionFile.findFirst({
    where: { id: fileId, origin: uploadable, uploadedById: me.id, application: { companyId: me.companyId } },
    select: { applicationId: true, origin: true, fileName: true, fileKey: true, size: true, sha256: true, uploadedAt: true },
  });
  if (!file) return { ok: false, message: NO_FILE };
  const { applicationId } = file;
  const notice = file.origin === "result_notice";
  if (notice && (replacesId || place.requiredDocId)) return { ok: false, message: "결과 안내문은 제출한 서류와 이을 수 없어요" };
  // 응답을 못 받고 다시 누른 경우
  if (file.uploadedAt) return { ok: true, id: applicationId };
  if (!(await submissionStored(file.fileKey, file))) return { ok: false, message: "파일이 제대로 올라가지 않았어요. 다시 올려 주세요" };

  return guarded(() =>
    prisma.$transaction(async (tx): Promise<TrackingResult> => {
      await lockTracked(tx, me, applicationId);
      const files = await uploadedFiles(tx, applicationId);
      if (files.some((f) => f.id === fileId)) return { ok: true, id: applicationId };
      if (files.length >= MAX_FILES) refuse(`파일은 지원마다 ${MAX_FILES}개까지 보관할 수 있어요`);
      const old = replacesId ? groupFiles(files).current.find((c) => c.file.id === replacesId)?.file : null;
      if (replacesId && old?.origin !== "submitted") refuse("그 사이 이 파일이 바뀌었어요. 새로고침한 뒤 다시 해 주세요");
      const at = old ? { stepId: old.stepId, requiredDocId: old.requiredDocId } : place;
      await checkPlace(tx, applicationId, at);
      await tx.submissionFile.update({ where: { id: fileId }, data: { ...at, replacesId: old?.id ?? null, uploadedAt: new Date() } });
      const text = old ? `파일 다시 올림: ${old.fileName} → ${file.fileName}` : `${notice ? "결과 안내문" : "파일"} 올림: ${file.fileName}`;
      await tx.trackingLog.create({ data: { applicationId, kind: "change", text, userId: me.id } });
      return { ok: true, id: applicationId };
    }),
  );
}

/** 어느 단계에 낸 파일인지, 어느 서류인지 고친다. 이전 파일도 같이 옮긴다 */
export function moveFile(me: CurrentUser, id: string, version: number, fileId: string, place: FilePlace): Promise<TrackingResult> {
  return edit(me, id, version, async (tx) => {
    const files = await uploadedFiles(tx, id);
    const file = files.find((f) => f.id === fileId && f.origin !== "draft_copy" && !f.removedAt) ?? refuse(NO_FILE);
    if (file.origin === "result_notice" && place.requiredDocId) refuse("결과 안내문은 제출한 서류와 이을 수 없어요");
    await checkPlace(tx, id, place);
    if (file.stepId === place.stepId && file.requiredDocId === place.requiredDocId) return null;
    await tx.submissionFile.updateMany({ where: { id: { in: [fileId, ...ancestors(files, fileId).map((a) => a.id)] } }, data: place });
    return `파일 정보 고침: ${file.fileName}`;
  });
}

/** 목록에서 빼기·다시 넣기. 저장된 파일은 그대로다 */
export function setFileRemoved(me: CurrentUser, id: string, version: number, fileId: string, removed: boolean): Promise<TrackingResult> {
  return edit(me, id, version, async (tx) => {
    const files = await uploadedFiles(tx, id);
    const file = files.find((f) => f.id === fileId) ?? refuse(NO_FILE);
    if (!!file.removedAt === removed) return null;
    if (!removed && restoreConflicts(files, fileId)) refuse("이 파일을 뺀 뒤에 다른 파일로 다시 올렸어요. 그 파일을 먼저 빼 주세요");
    await tx.submissionFile.update({ where: { id: fileId }, data: { removedAt: removed ? new Date() : null } });
    return `${removed ? "파일을 목록에서 뺌" : "파일을 목록에 다시 넣음"}: ${file.fileName}`;
  });
}

/** 초안을 지금 내용 그대로 파일로 보관 (양식 채우기는 HWP, 아니면 DOCX). 제출본으로 세지 않는다 */
export async function keepDraftCopy(me: CurrentUser, applicationId: string, draftId: string): Promise<TrackingResult> {
  const draft = await prisma.draft.findFirst({
    where: { id: draftId, applicationId, application: { companyId: me.companyId, status: { in: TRACKED } } },
    select: { version: true, status: true, templateSource: true },
  });
  if (!draft) return { ok: false, message: "초안을 찾지 못했어요" };
  if (draft.status !== "ready") return { ok: false, message: "다 쓴 초안만 보관할 수 있어요" };

  let out: { buf: Uint8Array; fileName: string } | null = null;
  if (draft.templateSource === "fill") {
    try {
      out = await draftToHwp(draftId);
    } catch (e) {
      console.error("[submission-files] HWP 사본 실패", e);
      return { ok: false, message: "양식 파일을 만들지 못했어요. 초안 화면에서 HWP 받기가 되는지 확인해 주세요" };
    }
  }
  if (!out) {
    const doc = await loadExportDoc(draftId, me.companyId);
    if (!doc) return { ok: false, message: "초안을 찾지 못했어요" };
    out = { buf: await toDocx(doc), fileName: exportFileName(doc, "docx") };
  }
  const fileName = cleanName(out.fileName);
  const buf = new Uint8Array(out.buf);
  const sha256 = createHash("sha256").update(buf).digest("hex");
  const fileKey = newSubmissionKey(fileExt(fileName));
  await putSubmission(fileKey, buf, sha256);

  return guarded(() =>
    prisma.$transaction(async (tx): Promise<TrackingResult> => {
      await lockTracked(tx, me, applicationId);
      if ((await uploadedFiles(tx, applicationId)).length >= MAX_FILES) refuse(`파일은 지원마다 ${MAX_FILES}개까지 보관할 수 있어요`);
      await tx.submissionFile.create({
        data: { applicationId, origin: "draft_copy", draftId, fileName, fileKey, size: buf.length, sha256, uploadedById: me.id, uploadedAt: new Date() },
      });
      await tx.trackingLog.create({ data: { applicationId, kind: "change", text: `초안 v${draft.version} 사본 보관: ${fileName}`, userId: me.id } });
      return { ok: true, id: applicationId };
    }),
  );
}
