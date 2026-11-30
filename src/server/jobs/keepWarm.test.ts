import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { healthUrl, KEEP_WARM_MS, startKeepWarm } from "./keepWarm";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("배포된 주소(https)만 부른다", () => {
  expect(healthUrl("https://main.example.com")).toBe("https://main.example.com/api/health");
  expect(healthUrl(" https://main.example.com/ ")).toBe("https://main.example.com/api/health");
  expect(healthUrl("http://localhost:3000")).toBeNull();
  expect(healthUrl("")).toBeNull();
  expect(healthUrl("main.example.com")).toBeNull();
});

test("바로 한 번, 그 뒤로 주기마다 부르고 멈추면 더 부르지 않는다", async () => {
  fetchMock.mockImplementation(async () => new Response("{}"));
  const stop = startKeepWarm("https://main.example.com/api/health");
  await vi.advanceTimersByTimeAsync(0);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(KEEP_WARM_MS * 2);
  expect(fetchMock).toHaveBeenCalledTimes(3);
  stop();
  await vi.advanceTimersByTimeAsync(KEEP_WARM_MS * 2);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

test("실패해도 계속 부르고, 로그는 실패가 시작될 때와 다시 될 때만 남긴다", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  fetchMock
    .mockRejectedValueOnce(new Error("끊김"))
    .mockResolvedValueOnce(new Response("{}", { status: 503 }))
    .mockImplementation(async () => new Response("{}"));
  const stop = startKeepWarm("https://main.example.com/api/health");
  await vi.advanceTimersByTimeAsync(KEEP_WARM_MS * 3);
  stop();
  expect(fetchMock).toHaveBeenCalledTimes(4);
  expect(warn).toHaveBeenCalledTimes(1);
  expect(log).toHaveBeenCalledTimes(1);
});
