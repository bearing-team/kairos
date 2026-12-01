import { describe, expect, it } from "vitest";
import { dueReminderText, mention, requestUpdateText, workRequestText } from "./messages";
import { dueLabel } from "@/components/requests/view";
import { requestHref } from "@/lib/requests";

describe("구성원 요청 Slack 문장", () => {
  it("Slack 멤버 ID가 있으면 멘션, 없으면 굵은 이름", () => {
    expect(mention({ name: "김하나", email: "a@b.c", slackUserId: "U0ABC123" })).toBe("<@U0ABC123>");
    expect(mention({ name: "김하나", email: "a@b.c", slackUserId: null })).toBe("*김하나*");
    expect(mention({ name: "<김>", email: null, slackUserId: "bad id" })).toBe("*&lt;김&gt;*");
  });

  it("종류별 조사·섹션·메시지 인용·기한", () => {
    const text = workRequestText({
      kind: "supplement",
      to: "<@U1>",
      from: "이둘",
      title: "창업도약패키지",
      url: "https://kairos.example/applications/a/draft",
      sectionTitle: "시장 분석",
      message: "최근 3년 수치\n출처도 <꼭>",
      dueAt: new Date("2026-12-03T14:59:59Z"),
    });
    expect(text.split("\n")).toEqual([
      "<@U1> 님, 이둘님이 <https://kairos.example/applications/a/draft|창업도약패키지> ‘시장 분석’ 보강을 요청했어요",
      "> 최근 3년 수치",
      "> 출처도 &lt;꼭&gt;",
      "기한: 12.03까지",
    ]);
    expect(workRequestText({ kind: "review", to: "*A*", from: "B", title: "T", url: null, sectionTitle: null, message: "", dueAt: null })).toBe("*A* 님, B님이 T 리뷰를 요청했어요");
  });

  it("완료·거절·취소·다시 열기: 상대방에게 한 줄, 남긴 말은 인용", () => {
    const base = { to: "<@U1>", by: "이<둘>", kind: "supplement" as const, title: "창업도약패키지", url: "https://kairos.example/d", sectionTitle: "시장 분석", note: null };
    const head = "<@U1> 님, 이&lt;둘&gt;님이 <https://kairos.example/d|창업도약패키지> ‘시장 분석’ 보강 요청을";
    expect(requestUpdateText({ ...base, action: "done" })).toBe(`${head} 완료했어요`);
    expect(requestUpdateText({ ...base, action: "reopened", note: "연도도\n<!channel>" })).toBe(`${head} 다시 열었어요\n> 연도도\n> &lt;!channel&gt;`);
    expect(requestUpdateText({ ...base, action: "declined", url: null, sectionTitle: null, kind: "write", note: "바빠요" })).toBe("<@U1> 님, 이&lt;둘&gt;님이 창업도약패키지 작성 요청을 거절했어요\n> 바빠요");
    expect(requestUpdateText({ ...base, action: "canceled" })).toBe(`${head} 취소했어요`);
  });
});

it("기한 알림은 한 사람의 일을 모아서 한 번에", () => {
  const item = { title: "창업<도약>", url: "https://kairos.example/d", kind: "review" as const, round: 2, sectionTitle: null, when: "하루 지남" };
  expect(dueReminderText("<@U1>", [item, { ...item, title: "바우처", url: null, kind: "write", round: null, sectionTitle: "시장 분석", when: "내일까지" }]).split("\n")).toEqual([
    "<@U1> 님, 기한을 확인할 요청이 2건 있어요",
    "• <https://kairos.example/d|창업&lt;도약&gt;> 2차 리뷰 — *하루 지남*",
    "• 바우처 ‘시장 분석’ 작성 요청 — *내일까지*",
  ]);
});

describe("요청 기한·링크", () => {
  const now = new Date("2026-11-27T01:00:00Z"); // 금 10:00 KST
  it("KST 날짜로 남은 날을 센다", () => {
    expect(dueLabel(new Date("2026-11-27T14:59:59Z"), now)).toEqual({ label: "11.27(금) · 오늘까지", urgent: true, overdue: false });
    expect(dueLabel(new Date("2026-11-28T14:59:59Z"), now).label).toBe("11.28(토) · 내일까지");
    expect(dueLabel(new Date("2026-12-03T14:59:59Z"), now)).toEqual({ label: "12.03(목) · D-6", urgent: false, overdue: false });
    expect(dueLabel(new Date("2026-11-25T14:59:59Z"), now)).toEqual({ label: "11.25(수) · 2일 지남", urgent: true, overdue: true });
  });
  it("섹션이 있으면 그 버전·위치로", () => {
    expect(requestHref("a1", null)).toBe("/applications/a1/draft");
    expect(requestHref("a1", { order: 3, draft: { version: 2 } })).toBe("/applications/a1/draft?v=2#sec-3");
  });
});
