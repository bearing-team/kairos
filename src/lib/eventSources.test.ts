import { describe, expect, it } from "vitest";
import { SUGGESTED_EVENT_SOURCES, isSuggestedConnected } from "./eventSources";

const [bizinfo, busan] = SUGGESTED_EVENT_SOURCES;

describe("isSuggestedConnected", () => {
  it("API는 종류로, 페이지는 주소로 본다", () => {
    expect(isSuggestedConnected(bizinfo, [{ kind: "bizinfo_api", url: "https://www.bizinfo.go.kr/uss/rss/bizinfoEventApi.do" }])).toBe(true);
    expect(isSuggestedConnected(bizinfo, [{ kind: "page", url: busan.url }])).toBe(false);
    expect(isSuggestedConnected(busan, [{ kind: "page", url: busan.url }])).toBe(true);
    expect(isSuggestedConnected(busan, [{ kind: "page", url: "https://luma.com/seoul" }])).toBe(false);
  });
});
