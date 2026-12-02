"use client";

import { useEffect } from "react";
import Link from "next/link";
import { buttonClass } from "@/components/ui/Button";

/** 홈을 읽다가 실패했을 때 (DB가 잠깐 끊기는 등). 다시 읽기 + 다른 화면으로 가는 길 */
export default function HomeError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error("[home]", error);
  }, [error]);

  return (
    <section role="alert" className="flex flex-col items-start gap-4 rounded-xl border border-line bg-surface p-6 md:p-8">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-[20px] leading-[1.4] font-bold">홈을 불러오지 못했어요</h1>
        <p className="m-0 text-[14px] leading-[1.7] text-ink-3">잠시 뒤 다시 시도해 주세요. 계속 안 되면 다른 메뉴에서 먼저 확인할 수 있어요.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => retry()} className={buttonClass("primary", "md")}>
          다시 불러오기
        </button>
        <Link href="/announcements" className="text-[14px] font-semibold text-accent hover:text-accent-hover">
          전체 공고 보기
        </Link>
      </div>
    </section>
  );
}
