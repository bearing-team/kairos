// 파일 저장소 (공고 첨부·양식, 제출 파일).
// - STORAGE_DRIVER=local(기본): 로컬 디스크 STORAGE_DIR(기본 ./storage)
// - STORAGE_DRIVER=s3: S3_BUCKET. 배포(Amplify 웹 + Fargate 워커)는 디스크가 남지 않아서 이쪽.
//   자격 증명은 기본 체인(Amplify 컴퓨트 역할·ECS 작업 역할). S3 호환 저장소면 S3_ENDPOINT + S3_ACCESS_KEY/S3_SECRET_KEY
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client, S3ServiceException } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

// turbopackIgnore: 이 경로 때문에 standalone 빌드가 프로젝트 전체(.env 포함)를 묶지 않게
const root = () => resolve(/*turbopackIgnore: true*/ process.env.STORAGE_DIR?.trim() || "storage");
const s3Enabled = () => process.env.STORAGE_DRIVER?.trim() === "s3";
const objectKey = (key: string) => `attachments/${key}`;

let s3: S3Client | null = null;
function s3Client(): { client: S3Client; bucket: string } {
  const bucket = process.env.S3_BUCKET?.trim();
  if (!bucket) throw new Error("STORAGE_DRIVER=s3인데 S3_BUCKET이 없어요");
  if (!s3) {
    const endpoint = process.env.S3_ENDPOINT?.trim() || undefined;
    const accessKeyId = process.env.S3_ACCESS_KEY?.trim();
    const secretAccessKey = process.env.S3_SECRET_KEY?.trim();
    s3 = new S3Client({
      // Amplify는 AWS_ 로 시작하는 환경 변수를 못 넣게 해서 S3_REGION을 따로 둔다
      region: process.env.S3_REGION?.trim() || process.env.AWS_REGION || "ap-northeast-2",
      endpoint,
      forcePathStyle: Boolean(endpoint),
      credentials: accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : undefined,
    });
  }
  return { client: s3, bucket };
}

/** 내용 해시로 이름을 정한다 → 같은 파일은 한 번만 저장 */
export async function putFile(buf: Uint8Array, ext: string): Promise<{ key: string; sha256: string }> {
  const sha256 = createHash("sha256").update(buf).digest("hex");
  const safeExt = ext.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) || "bin";
  const key = `${sha256}.${safeExt}`;
  if (s3Enabled()) {
    const { client, bucket } = s3Client();
    await client.send(new PutObjectCommand({ Bucket: bucket, Key: objectKey(key), Body: buf }));
    return { key, sha256 };
  }
  await mkdir(join(root(), "attachments"), { recursive: true });
  await writeFile(join(root(), "attachments", key), buf);
  return { key, sha256 };
}

export async function getFile(key: string): Promise<Uint8Array> {
  if (!/^[a-f0-9]{64}\.[a-z0-9]{1,8}$/.test(key)) throw new Error("잘못된 파일 키");
  if (s3Enabled()) {
    const { client, bucket } = s3Client();
    const r = await client.send(new GetObjectCommand({ Bucket: bucket, Key: objectKey(key) }));
    if (!r.Body) throw new Error("빈 파일");
    return r.Body.transformToByteArray();
  }
  return new Uint8Array(await readFile(join(root(), "attachments", key)));
}

// ── 제출 파일 ─────────────────────────────
// 첨부와 달리 이름을 무작위로 정한다 (내용 해시를 안다고 남의 파일을 가리킬 수 없게).
// Amplify는 응답 크기 제한(5.72MB)이 있고 요청 제한은 문서에 없어서, S3일 때는 브라우저가 서명 주소로 직접 주고받는다.

// 서명·도장 이미지(sign-marks/)와 날인 문서(sign-docs/)도 같은 방식으로 둔다
const STORED_KEY = /^(submissions|sign-marks|sign-docs)\/[a-f0-9]{48}\.[a-z0-9]{1,8}$/;
const UPLOAD_SECONDS = 10 * 60;
const DOWNLOAD_SECONDS = 60;
const checkedKey = (key: string) => {
  if (!STORED_KEY.test(key)) throw new Error("잘못된 파일 키");
  return key;
};
const localPath = (key: string) => join(root(), "attachments", ...checkedKey(key).split("/"));
const hexToBase64 = (hex: string) => Buffer.from(hex, "hex").toString("base64");

export const newSubmissionKey = (ext: string) => newStoredKey("submissions", ext);
export const newStoredKey = (folder: "submissions" | "sign-marks" | "sign-docs", ext: string) => checkedKey(`${folder}/${randomBytes(24).toString("hex")}.${ext}`);
export const submissionsOnS3 = s3Enabled;

/** 브라우저가 S3에 바로 올릴 주소. 해시가 서명에 들어가서, 내용이 다르면 S3가 거절한다 */
export async function submissionUploadUrl(key: string, sha256: string): Promise<{ url: string; headers: Record<string, string> }> {
  const { client, bucket } = s3Client();
  const checksum = hexToBase64(sha256);
  const url = await getSignedUrl(client, new PutObjectCommand({ Bucket: bucket, Key: objectKey(checkedKey(key)), ChecksumSHA256: checksum }), {
    expiresIn: UPLOAD_SECONDS,
    // 주소 뒤(쿼리)로 옮기지 않고 헤더로 보내야 S3가 내용과 맞춰 본다
    unhoistableHeaders: new Set(["x-amz-checksum-sha256"]),
  });
  return { url, headers: { "x-amz-checksum-sha256": checksum } };
}

/** 잠깐만 쓸 수 있는 받기 주소 (S3) */
export function submissionDownloadUrl(key: string, disposition: string, contentType: string): Promise<string> {
  const { client, bucket } = s3Client();
  return getSignedUrl(
    client,
    new GetObjectCommand({ Bucket: bucket, Key: objectKey(checkedKey(key)), ResponseContentDisposition: disposition, ResponseContentType: contentType }),
    { expiresIn: DOWNLOAD_SECONDS },
  );
}

/** 서버가 가진 내용을 저장 (초안 사본, 로컬 업로드) */
export async function putSubmission(key: string, buf: Uint8Array, sha256: string): Promise<void> {
  if (s3Enabled()) {
    const { client, bucket } = s3Client();
    await client.send(new PutObjectCommand({ Bucket: bucket, Key: objectKey(checkedKey(key)), Body: buf, ChecksumSHA256: hexToBase64(sha256) }));
    return;
  }
  await mkdir(dirname(localPath(key)), { recursive: true });
  await writeFile(localPath(key), buf);
}

/** 저장된 파일 내용 (로컬·S3). 서버가 읽어서 쓸 때만 (화면으로 큰 파일을 보내지 않는다) */
export async function readStoredFile(key: string): Promise<Uint8Array> {
  if (!s3Enabled()) return readLocalSubmission(key);
  const { client, bucket } = s3Client();
  const r = await client.send(new GetObjectCommand({ Bucket: bucket, Key: objectKey(checkedKey(key)) }));
  if (!r.Body) throw new Error("빈 파일");
  return r.Body.transformToByteArray();
}

/** 로컬 저장소의 제출 파일 */
export const readLocalSubmission = async (key: string) => new Uint8Array(await readFile(localPath(key)));

/** 저장된 파일이 올리겠다고 한 것과 크기·내용이 같은지 */
export async function submissionStored(key: string, expected: { size: number; sha256: string }): Promise<boolean> {
  if (!s3Enabled()) {
    const buf = await readLocalSubmission(key).catch(() => null);
    return !!buf && buf.length === expected.size && createHash("sha256").update(buf).digest("hex") === expected.sha256;
  }
  const { client, bucket } = s3Client();
  try {
    const r = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: objectKey(checkedKey(key)), ChecksumMode: "ENABLED" }));
    return r.ContentLength === expected.size && r.ChecksumSHA256 === hexToBase64(expected.sha256);
  } catch (e) {
    // 목록 권한이 없으면 없는 파일도 403으로 온다
    if (e instanceof S3ServiceException && [403, 404].includes(e.$metadata.httpStatusCode ?? 0)) return false;
    throw e;
  }
}
