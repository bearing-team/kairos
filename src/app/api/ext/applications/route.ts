import { ExtError, extOptions, withExtension } from "@/server/extension/auth";
import { extensionApplications } from "@/server/extension/service";

// 크롬 확장: 지원 고르기 (?host=열린 사이트)
export const OPTIONS = extOptions;
export const GET = (req: Request) =>
  withExtension(req, async (me) => {
    const host = new URL(req.url).searchParams.get("host")?.trim().toLowerCase() ?? "";
    if (!/^[a-z0-9.-]{1,253}(:\d{1,5})?$/.test(host)) throw new ExtError("사이트 주소가 이상해요");
    return extensionApplications(me, host);
  });
