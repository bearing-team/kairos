"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { LIST_HREF_KEY, safeListHref } from "@/lib/announcementList";

/** 목록이 지금 주소(탭·필터·페이지)를 기억해 두면 상세의 "목록으로"가 그리로 돌아간다 */
export function RememberList({ href }: { href: string }) {
  useEffect(() => {
    try {
      sessionStorage.setItem(LIST_HREF_KEY, href);
    } catch {
      // 저장소를 못 쓰면 기본 목록으로 돌아간다
    }
  }, [href]);
  return null;
}

const noop = () => () => {};
function readList() {
  try {
    return safeListHref(sessionStorage.getItem(LIST_HREF_KEY));
  } catch {
    return "/announcements";
  }
}

export function BackToList({ label = "전체 공고" }: { label?: string }) {
  // 서버에서는 기본 목록, 브라우저에서는 기억한 목록
  const href = useSyncExternalStore(noop, readList, () => "/announcements");
  return (
    <Link href={href} className="-mb-4 inline-flex w-fit items-center gap-1.5 text-[14px] font-semibold text-ink-2 hover:text-ink">
      <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
      {label}
    </Link>
  );
}
