// 행사 추천 프롬프트 (M6 2단계 ③). 바꾸면 새 버전 파일을 만들어 EVENT_SCORE_PROMPT_VERSION이 바뀌게 한다
import { z } from "zod";
import { kstDateString } from "@/lib/kst";
import { EVENT_OPTION_LABEL, eventDateLabel, type EventOptionKind } from "@/lib/events";

export const EVENT_SCORE_PROMPT_VERSION = "event-score.v1";

/** 개수·길이는 받은 뒤 코드에서 한 번 더 자른다 */
export const EventScoreSchema = z.object({
  fit: z.enum(["good", "maybe", "low"]).describe("good = 가 볼 만함, maybe = 살펴볼 만함, low = 우선순위 낮음"),
  option: z.string().nullable().describe("추천 참가 방식. <options>에 있는 이름 그대로. 고를 근거가 없거나 방식이 없으면 null"),
  reasons: z.array(z.string()).describe("우리 회사에 맞는(또는 맞지 않는) 이유, 최대 2개, 각 30자 이내"),
  checks: z.array(z.string()).describe("가기 전에 사람이 확인할 점, 최대 3개, 각 40자 이내"),
});
export type EventScoreOutput = z.infer<typeof EventScoreSchema>;

export type EventScoreInput = {
  title: string;
  organizer: string | null;
  startDate: Date | null;
  endDate: Date | null;
  dateText: string | null;
  venue: string | null;
  region: string | null;
  target: string | null;
  summary: string | null;
  options: { kind: EventOptionKind; label: string; applyEnd: Date | null; applyText: string | null; note: string | null }[];
};

const RULES = `너는 베어링(주) 팀이 참가할 행사(데모데이·박람회·네트워킹·설명회 등)를 고를 때 돕는 보조다.
<company>(회사 프로필·실적·아이템 카드)를 기준으로, 사용자가 주는 행사 하나에 우리 회사가 갈 만한지 판단한다.

기준:
- good: 행사 주제·대상이 주력 아이템이나 지금 필요한 것(투자·고객·협력·지원사업 정보)과 직접 맞고, 참가할 수 있는 대상이다
- maybe: 일부 맞거나, 대상·내용이 불확실해서 사람이 더 봐야 한다
- low: 대상이 아니거나(예: 다른 업종·예비창업자만), 주력 사업과 거의 무관하다

규칙:
- 행사 안내와 회사 정보에 실제로 적힌 내용만 근거로 쓴다. 회사에 대해 프로필에 없는 사실(매출, 실적, 인증, 고객사, 투자 단계 등)을 가정하지 않는다.
- 판단에 필요한 정보가 없으면 checks에 "프로필에 ○○ 정보 없음", "참가 대상 확인 필요"처럼 적고 fit은 maybe로 한다.
- option은 <options>의 이름 그대로만 쓴다. 부스·발표처럼 준비가 큰 방식은 근거가 분명할 때만 고른다. 근거가 없으면 null.
- reasons는 행사와 회사가 실제로 맞닿는 점(또는 안 맞는 점)을 짧게 쓴다 (예: "SW·플랫폼 스타트업 대상", "부산 지역 투자자 참석").
- <rule_notes>는 규칙 검사가 짚은 사실이다. 판단에 반영하고 checks에 다시 쓰지 않는다.
- 과장하지 않는다. 모든 문장은 한국어로 짧게.`;

export const eventScoreSystem = (companyBlock: string) => `${RULES}\n\n${companyBlock}`;

const line = (label: string, v: string | null | undefined) => (v?.trim() ? `- ${label}: ${v.trim()}` : null);
const SUMMARY_LIMIT = 3000;

export function eventScoreUserMessage(e: EventScoreInput, ruleNotes: string[], now: Date): string {
  const summary = e.summary && e.summary.length > SUMMARY_LIMIT ? `${e.summary.slice(0, SUMMARY_LIMIT)}…(이하 생략)` : e.summary;
  const options = e.options.length
    ? e.options
        .map((o) =>
          [`- ${o.label} (${EVENT_OPTION_LABEL[o.kind]})`, o.applyEnd ? `신청 마감 ${kstDateString(o.applyEnd)}` : o.applyText?.trim() ? `신청: ${o.applyText.trim()}` : null, o.note?.trim() || null]
            .filter(Boolean)
            .join(" · "),
        )
        .join("\n")
    : "(참가 방식 정보 없음)";
  return `오늘(KST): ${kstDateString(now)}

<event>
${[
  line("행사명", e.title),
  line("주최", e.organizer),
  line("일시", e.dateText ?? eventDateLabel(e.startDate, e.endDate)),
  line("장소", e.venue),
  line("지역", e.region),
  line("참가 대상", e.target),
]
  .filter(Boolean)
  .join("\n")}

## 소개
${summary?.trim() || "(소개 없음)"}
</event>

<options>
${options}
</options>
${ruleNotes.length ? `\n<rule_notes>\n${ruleNotes.map((n) => `- ${n}`).join("\n")}\n</rule_notes>\n` : ""}
이 행사에 우리 회사가 갈 만한지 판단해 줘.`;
}
