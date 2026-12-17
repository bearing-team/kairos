import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { pgSsl } from "./dbSsl";

// 개발 중 HMR로 클라이언트가 여러 개 생기지 않게 전역에 보관
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// 새 연결은 TLS·인증까지 여러 번 오가서 비싸다. pg 기본값(10초)이면 잠깐 읽다가 누를 때마다 다시 연결하므로 4분 동안 둔다
// (allowExitOnIdle: 쉬는 연결만 남으면 스크립트가 바로 끝나게)
const IDLE_MS = 4 * 60_000;

function createClient() {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, ssl: pgSsl(process.env.DATABASE_URL), idleTimeoutMillis: IDLE_MS, keepAlive: true, allowExitOnIdle: true });
  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
