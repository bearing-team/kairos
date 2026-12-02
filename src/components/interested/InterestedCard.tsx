import Link from "next/link";
import { AlertCircle, Check, Paperclip, Star } from "lucide-react";
import { ScoreBadge } from "@/components/ui/ScoreBadge";
import { TimelineBar } from "@/components/ui/TimelineBar";
import { buttonClass } from "@/components/ui/Button";
import { StatusButton } from "@/components/announcements/StatusButton";
import { ExcludeDialog } from "@/components/detail/ExcludeDialog";
import { OwnerSelect } from "@/components/review/ReviewPanel";
import { attachmentLabel, pickedLabel } from "@/lib/interested";
import type { InterestedItem } from "@/server/interested";

type Member = { id: string; name: string | null; email: string | null };

const ELIGIBILITY = {
  eligible: { label: "자격 충족", tone: "text-ink-2" },
  uncertain: { label: "자격 확인 필요", tone: "text-urgent-text" },
  ineligible: { label: "자격 미달 가능성", tone: "text-urgent-text" },
} as const;

const SHOWN = 2;
const textButton = "h-9 rounded-full px-3 text-[13px] font-semibold text-ink-2 transition-colors hover:bg-surface-subtle hover:text-ink";

/**
 * 관심 공고 결정 카드: 지원할지 정하는 데 필요한 것(적합도·마감·맞는 이유·확인 필요·자격·첨부·담당자)을 한 장에.
 * 주요 행동은 "초안 만들기"(= 지원하기로 정함 → transition(drafting) → 보드 "초안 작성"). 카드가 여러 장이라 soft 버튼
 */
export function InterestedCard({ item, members, now }: { item: InterestedItem; members: Member[]; now: Date }) {
  const eligibility = item.eligibility ? ELIGIBILITY[item.eligibility] : null;
  const titleId = `interested-${item.id}`;
  return (
    <li>
      <article aria-labelledby={titleId} className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-5 md:p-6">
        <div className="flex flex-wrap items-start gap-x-5 gap-y-4">
          <ScoreBadge score={item.score} status={item.scoreStatus} />
          <div className="flex min-w-0 flex-1 basis-[200px] flex-col gap-1 md:basis-[280px]">
            <Link id={titleId} href={`/announcements/${item.announcementId}`} className="text-[17px] leading-[1.45] font-bold [overflow-wrap:anywhere] hover:text-accent">
              {item.title}
            </Link>
            <span className="text-[13px] leading-[1.5] text-ink-3 [overflow-wrap:anywhere]">{item.meta.join(" · ") || "기관 정보 없음"}</span>
          </div>
          <div className="w-full md:w-[240px] md:flex-none">
            <TimelineBar t={item.t} start={item.applyStart} end={item.applyEnd} />
          </div>
        </div>

        {item.reasons.length || item.checks.length ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Points title="맞는 이유" items={item.reasons} kind="reason" empty="아직 근거가 없어요" />
            <Points title="확인 필요" items={item.checks} kind="check" empty="따로 확인할 점이 없어요" />
          </div>
        ) : (
          <p className="m-0 rounded-lg bg-surface-subtle px-4 py-3 text-[13px] text-ink-3">
            {item.scoreStatus === "failed" ? "점수를 매기지 못해 근거가 없어요. 공고를 열어 직접 확인해 주세요." : "아직 점수와 근거가 없어요. 매기면 여기에 맞는 이유와 확인할 점이 보여요."}
          </p>
        )}

        <ul className="m-0 flex list-none flex-wrap items-center gap-x-4 gap-y-1 p-0 text-[13px] text-ink-3">
          {eligibility ? <li className={`font-semibold ${eligibility.tone}`}>{eligibility.label}</li> : null}
          <li className="flex items-center gap-1.5">
            <Paperclip size={14} strokeWidth={2} aria-hidden="true" />
            {attachmentLabel(item.attachments)}
          </li>
          <li className="flex items-center gap-1.5">
            <Star size={14} strokeWidth={2} aria-hidden="true" />
            {pickedLabel(item.pickedBy.at, item.pickedBy.name, now)}
          </li>
        </ul>

        <div className="flex flex-col gap-3 border-t border-line pt-4 md:flex-row md:items-center md:justify-between">
          <div className="md:w-[260px]">
            <OwnerSelect applicationId={item.id} ownerId={item.ownerId} members={members} />
          </div>
          <div className="flex flex-wrap items-center gap-1 md:justify-end">
            <StatusButton applicationId={item.id} to="triage" label="관심 해제" pendingLabel="해제하는 중" className={textButton} />
            <ExcludeDialog applicationId={item.id} className={textButton} />
            <StatusButton
              applicationId={item.id}
              to="drafting"
              label="초안 만들기"
              pendingLabel="시작하는 중"
              redirectTo={`/applications/${item.id}/draft`}
              className={buttonClass("soft", "sm", "ml-1")}
            />
          </div>
        </div>
      </article>
    </li>
  );
}

function Points({ title, items, kind, empty }: { title: string; items: string[]; kind: "reason" | "check"; empty: string }) {
  const rest = items.length - SHOWN;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="m-0 text-[13px] font-semibold text-ink-3">
        {title}
        {items.length ? ` ${items.length}` : ""}
      </h3>
      {items.length ? (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {items.slice(0, SHOWN).map((r) => (
            <li key={r} className="flex items-start gap-2 text-[14px] leading-[1.55]">
              {kind === "reason" ? (
                <Check size={16} strokeWidth={2.4} aria-hidden="true" className="mt-0.5 flex-none text-accent" />
              ) : (
                <AlertCircle size={16} strokeWidth={2.2} aria-hidden="true" className="mt-0.5 flex-none text-urgent" />
              )}
              {r}
            </li>
          ))}
          {rest > 0 ? <li className="pl-6 text-[13px] text-ink-3">그 밖에 {rest}개는 공고 상세에서 볼 수 있어요</li> : null}
        </ul>
      ) : (
        <p className="m-0 text-[13px] text-ink-3">{empty}</p>
      )}
    </section>
  );
}
