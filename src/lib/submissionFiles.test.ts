import { describe, expect, it } from "vitest";
import { ancestors, checkSubmissionFile, formatSize, groupFiles, isImage, MAX_SUBMISSION_BYTES, restoreConflicts, viewType } from "./submissionFiles";

const f = (id: string, replacesId: string | null = null, removed = false) => ({ id, replacesId, removedAt: removed ? new Date() : null });
const shape = (files: ReturnType<typeof f>[]) => groupFiles(files).current.map((c) => [c.file.id, ...c.previous.map((p) => p.id)]);

describe("checkSubmissionFile", () => {
  it("형식·크기를 확인한다", () => {
    expect(checkSubmissionFile("사업계획서.HWP", 10)).toBeNull();
    expect(checkSubmissionFile("a.pdf", MAX_SUBMISSION_BYTES)).toBeNull();
    expect(checkSubmissionFile("a.pdf", MAX_SUBMISSION_BYTES + 1)).toContain("50MB");
    expect(checkSubmissionFile("a.pdf", 0)).toContain("빈 파일");
    expect(checkSubmissionFile("a.pdf.html", 10)).toContain("형식");
    expect(checkSubmissionFile("pdf", 10)).toContain("형식");
  });
  it("이미지와 PDF만 브라우저에서 바로 연다", () => {
    expect(checkSubmissionFile("결과.webp", 10)).toBeNull();
    expect([viewType("결과.PNG"), viewType("결과.webp"), viewType("안내.pdf")]).toEqual(["image/png", "image/webp", "application/pdf"]);
    expect([viewType("a.hwp"), viewType("a.svg"), viewType("a.png.html"), viewType("png")]).toEqual([null, null, null, null]);
    expect([isImage("a.jpg"), isImage("a.pdf"), isImage("a.zip")]).toEqual([true, false, false]);
  });
  it("크기를 읽기 쉽게", () => {
    expect([formatSize(512), formatSize(2048), formatSize(6.5 * 1024 * 1024)]).toEqual(["512B", "2KB", "6.5MB"]);
  });
});

describe("이전 파일", () => {
  it("다시 낸 파일 아래에 이전 파일을 묶는다", () => {
    expect(shape([f("a"), f("b", "a"), f("c", "b"), f("x")])).toEqual([["c", "b", "a"], ["x"]]);
  });
  it("지금 파일을 빼면 이전 파일이 다시 지금 파일이 된다", () => {
    const files = [f("a"), f("b", "a", true)];
    expect(shape(files)).toEqual([["a"]]);
    expect(groupFiles(files).removed.map((r) => r.id)).toEqual(["b"]);
  });
  it("중간 파일을 빼도 앞뒤가 이어진다", () => {
    expect(shape([f("a"), f("b", "a", true), f("c", "b")])).toEqual([["c", "a"]]);
  });
  it("갈라지게 되는 되살리기만 막는다", () => {
    expect(restoreConflicts([f("a"), f("b", "a", true), f("c", "a")], "b")).toBe(true);
    expect(restoreConflicts([f("a"), f("b", "a", true)], "b")).toBe(false);
    expect(restoreConflicts([f("a"), f("b", "a", true), f("c", "b")], "b")).toBe(false);
    expect(restoreConflicts([f("a", null, true), f("b", "a")], "a")).toBe(false);
  });
  it("잘못된 순환이 있어도 멈춘다", () => {
    expect(ancestors([f("a", "b"), f("b", "a")], "a").length).toBeLessThanOrEqual(2);
  });
});
