import { beforeEach, expect, test, vi } from "vitest";

const findMany = vi.hoisted(() => vi.fn());
vi.mock("@/server/db", () => ({ prisma: { appSecret: { findMany } } }));

import { encryptSecret, ensureSecrets, secret } from "./secrets";

const row = (value: string) => ({ name: "SLACK_WEBHOOK_URL", ciphertext: encryptSecret(value), last4: value.slice(-4), updatedAt: new Date() });

beforeEach(() => {
  vi.stubEnv("AUTH_SECRET", "test-only");
  vi.stubEnv("SLACK_WEBHOOK_URL", "");
  const g = globalThis as Record<string, unknown>;
  delete g.__secrets;
  delete g.__secretsLoading;
  findMany.mockReset();
});

test("동시에 불러도 한 번만 읽는다", async () => {
  findMany.mockResolvedValue([row("one")]);
  await Promise.all([ensureSecrets(), ensureSecrets(), ensureSecrets()]);
  expect(findMany).toHaveBeenCalledTimes(1);
  expect(secret("SLACK_WEBHOOK_URL")).toBe("one");
});

test("저장 뒤 다시 읽은 값을, 먼저 시작해 늦게 끝난 읽기가 덮지 않는다", async () => {
  let finishOld!: (rows: unknown[]) => void;
  findMany.mockImplementationOnce(() => new Promise((r) => (finishOld = r))).mockResolvedValueOnce([row("new")]);
  const old = ensureSecrets();
  await vi.waitFor(() => expect(findMany).toHaveBeenCalledTimes(1));
  await ensureSecrets(true);
  finishOld([row("old")]);
  await old;
  expect(secret("SLACK_WEBHOOK_URL")).toBe("new");
});

test("읽기에 실패하면 다음에 다시 읽는다", async () => {
  findMany.mockRejectedValueOnce(new Error("끊김")).mockResolvedValueOnce([row("ok")]);
  await expect(ensureSecrets()).rejects.toThrow("끊김");
  await ensureSecrets();
  expect(secret("SLACK_WEBHOOK_URL")).toBe("ok");
});
