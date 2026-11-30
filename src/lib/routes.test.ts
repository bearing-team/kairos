import { describe, expect, it } from "vitest";
import { HOME_PATH, nextPath } from "./routes";

describe("nextPath", () => {
  it("앱 안의 주소는 그대로 쓴다", () => {
    expect(nextPath("/board")).toBe("/board");
    expect(nextPath("/announcements?status=new")).toBe("/announcements?status=new");
  });

  it("없거나 소개 페이지면 홈으로 보낸다", () => {
    for (const v of [undefined, null, "", "/"]) expect(nextPath(v)).toBe(HOME_PATH);
  });

  it("바깥 주소는 홈으로 보낸다", () => {
    for (const v of ["https://example.com", "//example.com", "board"]) expect(nextPath(v)).toBe(HOME_PATH);
  });
});
