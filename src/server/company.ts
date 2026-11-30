import { cache } from "react";
import { prisma } from "@/server/db";

/** 화면을 그리는 한 요청 안에서는 한 번만 읽는다 (워커·스크립트·서버 액션에서는 매번 읽는다) */
export const findCompany = cache(() => prisma.company.findFirst({ orderBy: { createdAt: "asc" } }));

/** 지금은 회사 1개. 없으면 만든다 (한 요청에서 두 번 만들지 않게 이것도 한 번만) */
export const getCompany = cache(async () => {
  const found = await findCompany();
  return found ?? prisma.company.create({ data: { name: "베어링(주)" } });
});
