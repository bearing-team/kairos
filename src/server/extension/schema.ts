import { z } from "zod";
import { INPUT_KINDS } from "@/lib/autofill/types";

// 확장이 보내는 칸 목록 검증. 길이를 묶어 큰 요청·이상한 값을 막는다
const s = (max: number) => z.string().max(max);

export const WebFieldSchema = z.object({
  key: s(200),
  label: s(200),
  kind: z.enum(INPUT_KINDS),
  required: z.boolean(),
  maxLength: z.number().int().positive().max(100_000).nullable(),
  unit: s(20).nullable(),
  options: z.array(s(200)).max(300),
  multi: z.boolean(),
  placeholder: s(200).nullable(),
  currentLength: z.number().int().min(0).max(1_000_000),
  hasValue: z.boolean(),
  group: s(200).nullable(),
  level: z.number().int().min(0).max(10),
  currentValue: s(20_000).optional(),
});

const host = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9.-]{1,253}(:\d{1,5})?$/, "사이트 주소가 이상해요");

export const PlanBody = z.object({
  host,
  applicationId: z.string().max(40).nullable(),
  fields: z.array(WebFieldSchema).max(200),
});

export const MappingBody = z.object({
  host,
  label: s(200).min(1),
  target: z.string().max(300).regex(/^(none|profile:[a-zA-Z]+|fact:.+|section:.+)$/, "연결 대상이 이상해요"),
});

export const ImportBody = z.object({
  host,
  applicationId: z.string().max(40),
  stepName: z.string().trim().min(1, "단계 이름을 넣어 주세요").max(60),
  fields: z.array(WebFieldSchema).min(1).max(200),
});
