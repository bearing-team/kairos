import Link from "next/link";
import { buttonClass } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";

/** 없는 지원, 다른 회사 지원, 제출 전으로 되돌린 지원 */
export default function TrackingNotFound() {
  return (
    <EmptyState
      title="지원을 찾지 못했어요"
      description="지웠거나 제출 전으로 되돌린 지원일 수 있어요. 제출 전 지원은 초안·리뷰에서 볼 수 있어요."
      action={
        <Link href="/history" className={buttonClass("soft", "md")}>
          지원 현황으로
        </Link>
      }
    />
  );
}
