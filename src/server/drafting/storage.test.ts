import { mkdtemp, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newSubmissionKey, putSubmission, readLocalSubmission, submissionDownloadUrl, submissionStored, submissionUploadUrl } from "./storage";

const body = new TextEncoder().encode("제출본");
const sha256 = createHash("sha256").update(body).digest("hex");

afterEach(() => vi.unstubAllEnvs());

describe("제출 파일 저장소", () => {
  it("로컬: 저장한 내용과 크기·해시를 맞춰 본다", async () => {
    const dir = await mkdtemp(join(tmpdir(), "kairos-sub-"));
    vi.stubEnv("STORAGE_DRIVER", "local");
    vi.stubEnv("STORAGE_DIR", dir);
    try {
      const key = newSubmissionKey("pdf");
      expect(await submissionStored(key, { size: body.length, sha256 })).toBe(false);
      await putSubmission(key, body, sha256);
      expect(await readLocalSubmission(key)).toEqual(body);
      expect(await submissionStored(key, { size: body.length, sha256 })).toBe(true);
      expect(await submissionStored(key, { size: body.length + 1, sha256 })).toBe(false);
      expect(await submissionStored(key, { size: body.length, sha256: "0".repeat(64) })).toBe(false);
      await expect(readLocalSubmission("submissions/../../secret.pdf")).rejects.toThrow("잘못된 파일 키");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("S3: 업로드는 내용 해시까지 서명하고, 받기는 첨부 파일로만 열린다", async () => {
    vi.stubEnv("STORAGE_DRIVER", "s3");
    vi.stubEnv("S3_BUCKET", "test-bucket");
    vi.stubEnv("S3_REGION", "ap-northeast-2");
    vi.stubEnv("S3_ACCESS_KEY", "test");
    vi.stubEnv("S3_SECRET_KEY", "test");
    const key = newSubmissionKey("pdf");
    const up = await submissionUploadUrl(key, sha256);
    const u = new URL(up.url);
    expect(u.pathname).toBe(`/attachments/${key}`);
    expect(u.searchParams.get("X-Amz-Expires")).toBe("600");
    expect(u.searchParams.get("X-Amz-SignedHeaders")?.split(";")).toContain("x-amz-checksum-sha256");
    expect([...u.searchParams.keys()].map((k) => k.toLowerCase())).not.toContain("x-amz-checksum-sha256");
    // 빈 내용의 기본 체크섬(CRC32)이 주소에 섞이면 실제 업로드가 거절된다
    expect([...u.searchParams.keys()].map((k) => k.toLowerCase())).not.toContain("x-amz-checksum-crc32");
    expect(up.headers["x-amz-checksum-sha256"]).toBe(Buffer.from(sha256, "hex").toString("base64"));

    const down = new URL(await submissionDownloadUrl(key, "attachment; filename*=UTF-8''a.pdf", "application/pdf"));
    expect(down.searchParams.get("response-content-disposition")).toContain("attachment");
    expect(down.searchParams.get("response-content-type")).toBe("application/pdf");
    expect(down.searchParams.get("X-Amz-Expires")).toBe("60");
  });
});
