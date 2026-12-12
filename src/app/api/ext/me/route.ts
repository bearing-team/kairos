import { extOptions, withExtension } from "@/server/extension/auth";
import { extensionMe } from "@/server/extension/service";

// 크롬 확장: 연결한 사용자·회사
export const OPTIONS = extOptions;
export const GET = (req: Request) => withExtension(req, (me) => extensionMe(me));
