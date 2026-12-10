import { extOptions, readBody, withExtension } from "@/server/extension/auth";
import { PlanBody } from "@/server/extension/schema";
import { extensionPlan } from "@/server/extension/service";

// 크롬 확장: 칸 목록 → 칸마다 넣을 값 (값은 회사 정보·초안에 있는 것만)
export const OPTIONS = extOptions;
export const POST = (req: Request) => withExtension(req, async (me) => extensionPlan(me, await readBody(req, PlanBody)));
