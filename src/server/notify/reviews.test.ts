import { describe, expect, it } from "vitest";
import { reviewCanceledText, reviewResponseText, reviewRoundText } from "./messages";

const kst = (ymd: string) => new Date(`${ymd}T00:00:00+09:00`);
const NOW = new Date("2026-11-23T00:30:00Z"); // 월 09:30 KST
const base = { title: "R&D <공고>", url: "https://app.test/d", round: 2 };

describe("리뷰 Slack 문구", () => {
  it("요청: 리뷰어를 한 메시지에서 멘션하고 글자를 이스케이프한다", () => {
    const t = reviewRoundText(
      { ...base, to: ["<@U123>", "*김리뷰*"], from: "A&B", message: "<!channel>\n2줄", dueAt: kst("2026-12-01"), applyStart: null, applyEnd: kst("2026-12-03"), empty: 2, checks: 0 },
      NOW,
    );
    expect(t).toContain("<@U123>, *김리뷰* 님, A&amp;B님이 <https://app.test/d|R&amp;D &lt;공고&gt;> 2차 리뷰를 요청했어요");
    expect(t).toContain("> &lt;!channel&gt;\n> 2줄");
    expect(t).toContain("12.01까지");
    expect(t).toContain("빈 칸 2");
    expect(t).not.toContain("확인 필요");
  });

  it("넘기기: 넘긴 사람과 남긴 말을 쓴다", () => {
    const t = reviewRoundText(
      { ...base, to: ["<@U9>"], from: "김리뷰", message: "출장이라 대신 봐 주세요", dueAt: null, applyStart: null, applyEnd: null, empty: 0, checks: 0, handoff: true },
      NOW,
    );
    expect(t.split("\n")[0]).toBe("<@U9> 님, 김리뷰님이 <https://app.test/d|R&amp;D &lt;공고&gt;> 2차 리뷰를 넘겼어요");
    expect(t).toContain("> 출장이라 대신 봐 주세요");
  });

  it("결과: 남은 사람이 있으면 남은 사람, 모두 답하면 다음 할 일", () => {
    const r = { ...base, to: ["<@U1>"], reviewer: "김리뷰", action: "changes" as const, note: "고쳐 주세요", comments: 3, pending: ["이리뷰"], next: "다음" };
    const head = "김리뷰님이 <https://app.test/d|R&amp;D &lt;공고&gt;> 2차 리뷰에서";
    expect(reviewResponseText(r).split("\n").at(-1)).toBe("열린 코멘트 3개 · 아직 답하지 않은 리뷰어: 이리뷰");
    expect(reviewResponseText({ ...r, action: "approved", note: null, comments: 0, pending: [] })).toBe(`<@U1> 님, ${head} 승인했어요\n다음`);
    expect(reviewResponseText({ ...r, to: [], action: "declined", note: null, pending: [], next: null })).toBe(`${head} 리뷰하기 어렵다고 했어요`);
  });

  it("취소는 한 번에 묶는다", () => {
    expect(reviewCanceledText({ to: ["<@U1>", "*이리뷰*"], title: "공고", url: null, note: "새 초안" })).toBe("<@U1>, *이리뷰* 님, 공고 리뷰는 이제 안 하셔도 돼요 (새 초안)");
  });
});
