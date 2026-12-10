import { extOptions, readBody, withExtension } from "@/server/extension/auth";
import { ImportBody } from "@/server/extension/schema";
import { importWebForm } from "@/server/drafting/webForm";

// 크롬 확장: 이 화면의 칸으로 초안 만들기 (templateSource=web)
export const OPTIONS = extOptions;
export const POST = (req: Request) => withExtension(req, async (me) => importWebForm(me, await readBody(req, ImportBody)));
