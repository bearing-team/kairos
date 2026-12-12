import { z } from "zod";

export const WEB_FIELD_MAP_PROMPT_VERSION = "web-field-map.v1";

/** 칸 이름 → 연결 대상 번호만 고른다. 값은 쓰지 않는다 (src/lib/autofill/plan.ts가 대상에서 값을 꺼냄) */
export const WebFieldMapSchema = z.object({
  fields: z.array(
    z.object({
      key: z.string().describe("입력으로 받은 칸 key 그대로"),
      target: z.number().int().describe("고른 대상 번호. 맞는 대상이 분명하지 않으면 0"),
    }),
  ),
});

export const WEB_FIELD_MAP_SYSTEM = `너는 정부지원사업 온라인 신청서의 칸 이름을 보고, 그 칸에 들어갈 값이 회사 정보의 어느 항목인지 고르는 보조다.

규칙:
- 칸마다 아래 <targets>의 번호 하나만 고른다. 값을 쓰거나 지어내지 않는다.
- 칸 이름·종류·보기·단위로 봤을 때 분명히 같은 뜻일 때만 고른다. 애매하면 0(모름).
  - 예: "대표자 성명" → 대표자, "회사 연락처" → 사무실 전화, "담당자 연락처" → 담당자 휴대전화
  - "성명"처럼 누구인지 모르는 칸은 0
- 서술형 칸(긴 글)은 제목이 같은 뜻인 초안 칸을 고른다. 없으면 0.
- 고르기 칸(보기가 있는 칸)은 대상 값이 보기 중 하나일 수 있을 때만 고른다.`;

export function webFieldMapUserMessage(fields: { key: string; label: string; kind: string; options: string[]; unit: string | null }[], targets: { label: string; group: string }[]): string {
  const t = targets.map((x, i) => `${i + 1}. [${x.group}] ${x.label}`).join("\n");
  const f = fields
    .map((x) => [`- key: ${x.key}`, `  칸: ${x.label}`, `  종류: ${x.kind}${x.unit ? ` (단위 ${x.unit})` : ""}`, x.options.length ? `  보기: ${x.options.slice(0, 20).join(" | ")}` : null].filter(Boolean).join("\n"))
    .join("\n");
  return `<targets>\n0. 모름\n${t}\n</targets>\n\n칸:\n${f}\n\n모든 칸에 대해 fields를 돌려줘.`;
}
