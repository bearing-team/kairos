import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // 마이그레이션은 풀러를 거치지 않는 직접 주소로 (풀러가 있는 DB면 DATABASE_URL_UNPOOLED. RDS는 둘이 같다). 없으면 DATABASE_URL
    url: process.env["DATABASE_URL_UNPOOLED"] || process.env["DATABASE_URL"],
  },
});
