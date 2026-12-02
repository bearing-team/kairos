import { cache } from "react";
import { prisma } from "@/server/db";

/** 화면을 그리는 한 요청 안에서는 한 번만 읽는다 (워커·스크립트·서버 액션에서는 매번 읽는다) */
export const findCompany = cache(() => prisma.company.findFirst({ orderBy: { createdAt: "asc" } }));

/** 지금은 회사 1개. 없으면 만든다 (한 요청에서 두 번 만들지 않게 이것도 한 번만) */
export const getCompany = cache(async () => {
  const found = await findCompany();
  return found ?? prisma.company.create({ data: { name: "베어링(주)" } });
});

/**
 * 로그인한 사람의 회사 (회사 프로필 화면·액션). `requireUser()`의 companyId로 읽는다.
 * 지금은 회사가 하나라 getCompany()와 같지만, 화면에서 고치는 데이터는 항상 내 회사 것만
 */
export const companyOf = cache((companyId: string) => prisma.company.findUniqueOrThrow({ where: { id: companyId } }));
