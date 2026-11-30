"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { HandHelping } from "lucide-react";
import { sendRequest } from "@/app/(app)/requests/actions";
import { Field, Select, TextArea, TextInput } from "@/components/form/fields";
import { OpenFormDialog } from "@/components/tracking/FormDialog";
import { buttonClass } from "@/components/ui/Button";
import { HELP_KINDS, REQUEST_KIND, type HelpKind } from "@/lib/requests";

export type HelpMember = { id: string; name: string; noSlack: boolean };
export type HelpSection = { id: string; title: string; empty: boolean };

type Ctx = { sectionIds: ReadonlySet<string>; available: boolean; sent: boolean; open: (sectionId: string | null) => void };
const HelpContext = createContext<Ctx>({ sectionIds: new Set(), available: false, sent: false, open: () => {} });

const PLACEHOLDER: Record<HelpKind, string> = {
  write: "예: 팀 구성을 써 주세요. 경력은 링크드인 기준으로",
  supplement: "예: 시장 규모에 최근 3년 수치와 출처를 넣어 주세요",
  other: "예: 사업자등록증 사본을 첨부해 주세요",
};

/**
 * 도움 요청 창을 한 곳에서 연다. 양식 채우기는 전체가 하나의 <form>이라,
 * 칸의 버튼은 여는 것만 하고 창은 그 폼 밖(여기)에 그린다. sections는 최신 초안 것만 넘긴다
 */
export function HelpRequestProvider({ applicationId, members, sections, today, children }: { applicationId: string; members: HelpMember[]; sections: HelpSection[]; today: string; children: ReactNode }) {
  const [target, setTarget] = useState<{ sectionId: string | null } | null>(null);
  const [sent, setSent] = useState(false);
  const available = members.length > 0;
  const value = useMemo<Ctx>(
    () => ({
      sectionIds: new Set(sections.map((s) => s.id)),
      available,
      sent,
      open: (sectionId) => {
        setSent(false);
        setTarget({ sectionId });
      },
    }),
    [sections, available, sent],
  );

  return (
    <HelpContext.Provider value={value}>
      {children}
      {target ? (
        <OpenFormDialog
          title="도움 요청하기"
          description="받는 사람에게 Slack으로 알려요. 공고 상태는 바뀌지 않아요."
          action={async (fd) => {
            const r = await sendRequest(applicationId, fd);
            if (r.ok) setSent(true);
            return r;
          }}
          submitLabel="요청 보내기"
          pendingLabel="보내는 중"
          onClose={() => setTarget(null)}
        >
          {(errors) => <Fields sectionId={target.sectionId} members={members} sections={sections} today={today} errors={errors} />}
        </OpenFormDialog>
      ) : null}
    </HelpContext.Provider>
  );
}

function Fields({ sectionId, members, sections, today, errors }: { sectionId: string | null; members: HelpMember[]; sections: HelpSection[]; today: string; errors: Record<string, string> }) {
  const [kind, setKind] = useState<HelpKind>(sections.find((s) => s.id === sectionId)?.empty ? "write" : "supplement");
  const [toId, setToId] = useState("");
  const to = members.find((m) => m.id === toId);

  return (
    <>
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-2 text-[14px] font-semibold text-ink">무엇을 부탁할까요</legend>
        <div className="flex flex-wrap gap-2">
          {HELP_KINDS.map((k) => (
            <label
              key={k}
              className="relative flex h-10 cursor-pointer items-center rounded-full border border-line bg-surface px-4 text-[14px] font-medium text-ink-2 has-[:checked]:border-transparent has-[:checked]:bg-accent-soft has-[:checked]:font-semibold has-[:checked]:text-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent"
            >
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
              {REQUEST_KIND[k].label.replace(" 요청", "")}
            </label>
          ))}
        </div>
        <p className="m-0 text-[13px] leading-[1.5] text-ink-3">{REQUEST_KIND[kind].hint}</p>
      </fieldset>
      <Field label="받는 사람" name="toId" error={errors.toId} help={to?.noSlack ? `${to.name}님은 Slack 멤버 ID가 없어 멘션 없이 이름만 표시돼요.` : undefined}>
        <Select
          name="toId"
          required
          value={toId}
          onChange={(e) => setToId(e.target.value)}
          placeholder="구성원 고르기"
          aria-invalid={!!errors.toId || undefined}
          options={members.map((m) => ({ value: m.id, label: m.name }))}
        />
      </Field>
      {sections.length ? (
        <Field label="위치" name="sectionId">
          <Select name="sectionId" defaultValue={sectionId ?? ""} placeholder="문서 전체" options={sections.map((s) => ({ value: s.id, label: s.title }))} />
        </Field>
      ) : null}
      <Field label="메시지" name="message" error={errors.message}>
        <TextArea name="message" rows={3} required maxLength={2000} invalid={!!errors.message} placeholder={PLACEHOLDER[kind]} />
      </Field>
      <Field label="기한 (선택)" name="due">
        <TextInput name="due" type="date" min={today} />
      </Field>
    </>
  );
}

/** 오른쪽 패널의 버튼. 문서 전체가 기본이다 */
export function HelpRequestButton() {
  const { available, sent, open } = useContext(HelpContext);
  if (!available) return <p className="m-0 text-[13px] leading-[1.6] text-ink-3">같은 회사 구성원이 가입하면 작성·보강을 요청할 수 있어요.</p>;
  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={() => open(null)} className={buttonClass("soft", "sm", "w-full")}>
        <HandHelping size={16} strokeWidth={2.2} aria-hidden="true" />
        도움 요청하기
      </button>
      {sent ? (
        <p role="status" className="m-0 text-[12px] text-[var(--status-submitted-fg)]">
          요청을 보냈어요
        </p>
      ) : null}
    </div>
  );
}

/** 섹션·칸의 버튼. 그 위치가 채워진 창을 연다. 이전 버전이거나 받을 사람이 없으면 보이지 않는다. icon은 칸 오른쪽에 아이콘만 */
export function SectionHelpButton({ sectionId, title, icon = false }: { sectionId: string; title: string; icon?: boolean }) {
  const { available, sectionIds, open } = useContext(HelpContext);
  if (!available || !sectionIds.has(sectionId)) return null;
  return (
    <button
      type="button"
      onClick={() => open(sectionId)}
      aria-label={`${title} 도움 요청`}
      title={icon ? "도움 요청" : undefined}
      className={
        icon
          ? "inline-flex size-10 flex-none items-center justify-center rounded-full text-ink-3 hover:bg-surface-subtle hover:text-ink"
          : "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-ink-2 hover:bg-surface-subtle"
      }
    >
      <HandHelping size={icon ? 18 : 16} strokeWidth={2} aria-hidden="true" />
      {icon ? null : "도움 요청"}
    </button>
  );
}
