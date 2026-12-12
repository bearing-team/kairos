import { extOptions, readBody, withExtension } from "@/server/extension/auth";
import { MappingBody } from "@/server/extension/schema";
import { saveMapping } from "@/server/extension/service";

// 크롬 확장: 사람이 고른 칸 연결 저장 (회사 + 사이트 + 칸 이름, 값은 저장하지 않음)
export const OPTIONS = extOptions;
export const POST = (req: Request) => withExtension(req, async (me) => saveMapping(me, await readBody(req, MappingBody)));
