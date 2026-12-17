// pg(Prisma 어댑터·pg-boss)의 TLS 설정. 운영 DB는 RDS(서울)라서 인증서를 RDS CA로 확인한다.
// 주소에 sslmode 등을 적으면 pg가 그걸 따르고(이 설정을 덮어씀) Node 기본 CA에는 RDS CA가 없어 연결이 실패하므로,
// RDS 주소에는 sslmode를 적지 않는다. 로컬·Neon처럼 RDS가 아닌 주소는 지금처럼 주소대로 둔다
import type { ConnectionOptions } from "node:tls";
import { RDS_CA } from "./rdsCa";

export function pgSsl(connectionString: string | undefined): ConnectionOptions | undefined {
  if (!connectionString) return undefined;
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    return undefined;
  }
  if (!url.hostname.endsWith(".rds.amazonaws.com")) return undefined;
  if (["sslmode", "ssl", "sslrootcert", "uselibpqcompat"].some((k) => url.searchParams.has(k))) return undefined;
  return { ca: RDS_CA, rejectUnauthorized: true };
}
