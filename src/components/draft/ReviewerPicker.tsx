"use client";

import { setReviewers } from "@/app/(app)/applications/draft-actions";
import { MemberPicker } from "@/components/ui/MemberPicker";

type U = { id: string; name: string | null; email: string | null };

/** 리뷰어 지정 (F5.2) */
export function ReviewerPicker({ applicationId, users, selected }: { applicationId: string; users: U[]; selected: string[] }) {
  return <MemberPicker users={users} selected={selected} save={(ids) => setReviewers(applicationId, ids)} label="리뷰어" addLabel="리뷰어 지정" />;
}
