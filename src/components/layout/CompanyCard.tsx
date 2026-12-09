import Link from "next/link";
import { connection } from "next/server";
import { PenLine } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";
import { findCompany } from "@/server/company";
import { formatYearsInBusiness } from "@/lib/kst";

const box = "flex flex-col items-center gap-1 rounded-[14px] bg-track p-4 text-center";

/** 사이드바 아래 회사 카드. "SW 스타트업 · 부산 · 업력 1년 미만"은 프로필에서 계산 */
export async function CompanyCard() {
  await connection();
  const company = await findCompany();

  if (!company) {
    return (
      <div className={box}>
        <span className="text-[14px] font-bold">회사 정보가 없어요</span>
        <Link href="/company" className={buttonClass("ink", "sm", "mt-2 w-full")}>
          프로필 만들기
        </Link>
      </div>
    );
  }

  const summary = [
    company.industryLabel,
    company.region,
    company.foundedAt ? formatYearsInBusiness(company.foundedAt, new Date()) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className={box}>
      <span className="text-[15px] font-bold">{company.name}</span>
      {summary ? <span className="text-[12px] leading-[1.6] text-ink-2">{summary}</span> : null}
      <Link href="/company" className={buttonClass("ink", "sm", "mt-2.5 w-full")}>
        <PenLine size={14} strokeWidth={2} aria-hidden="true" />
        프로필 수정하기
      </Link>
    </div>
  );
}

export function CompanyCardSkeleton() {
  return (
    <div className={box} aria-hidden="true">
      <span className="h-5 w-24 animate-pulse rounded-full bg-track" />
      <span className="h-4 w-40 animate-pulse rounded-full bg-track" />
    </div>
  );
}
