import { expect, test } from "vitest";
import { pgSsl } from "./dbSsl";

const RDS = "postgresql://kairos:pw@kairos.abc123.ap-northeast-2.rds.amazonaws.com:5432/kairos";

test("RDS 주소면 RDS CA로 인증서를 확인한다", () => {
  const ssl = pgSsl(RDS);
  expect(ssl?.rejectUnauthorized).toBe(true);
  expect(String(ssl?.ca)).toContain("BEGIN CERTIFICATE");
});

test("주소에 TLS 설정이 있거나 RDS가 아니면 건드리지 않는다", () => {
  expect(pgSsl(`${RDS}?sslmode=require`)).toBeUndefined();
  expect(pgSsl("postgresql://u:p@ep-x.ap-southeast-1.aws.neon.tech/db?sslmode=require")).toBeUndefined();
  expect(pgSsl("postgresql://u:p@localhost:5433/db")).toBeUndefined();
  expect(pgSsl(undefined)).toBeUndefined();
  expect(pgSsl("not a url")).toBeUndefined();
});
