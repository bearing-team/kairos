import { Fragment } from "react";
import { lineDiff } from "@/lib/diff";
import { splitChecks } from "@/lib/needsCheck";

/** 줄마다 추가·삭제를 보여 주는 비교. 【확인 필요】는 비교 중에도 눈에 띄게 둔다 */
export function DiffView({ before, after, label }: { before: string; after: string; label: string }) {
  // 빈 글자도 빈 줄 하나로 나뉜다. 지우거나 쓴 줄로 보이지 않게 뺀다
  const lines = lineDiff(before, after).filter((l) => l.text || !((l.type === "del" && !before) || (l.type === "add" && !after)));
  return (
    <div role="group" aria-label={label} className="flex flex-col rounded-lg border border-line p-3 text-[14px] leading-[1.7]">
      {lines.map((l, i) => (
        <div
          key={i}
          className={`rounded px-2 break-words whitespace-pre-wrap ${l.type === "add" ? "bg-[var(--status-submitted-bg)] text-[var(--status-submitted-fg)]" : l.type === "del" ? "bg-surface-subtle text-ink-3 line-through" : "text-ink-2"}`}
        >
          <span className="sr-only">{l.type === "add" ? "추가: " : l.type === "del" ? "삭제: " : ""}</span>
          {l.text
            ? splitChecks(l.text).map((p, j) =>
                p.check && l.type !== "del" ? (
                  <mark key={j} className="rounded-[6px] bg-check-bg px-1 font-semibold text-check-fg">
                    {p.text}
                  </mark>
                ) : (
                  <Fragment key={j}>{p.text}</Fragment>
                ),
              )
            : " "}
        </div>
      ))}
    </div>
  );
}

/** 짧은 값(양식의 칸)은 줄 비교 대신 "이전 → 지금" */
export function BeforeAfter({ before, after }: { before: string; after: string }) {
  const value = (v: string) => (v ? <span className="break-words whitespace-pre-wrap">{v}</span> : <span className="text-ink-3">빈 칸</span>);
  return (
    <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-lg bg-surface-subtle px-3 py-2 text-[13px] leading-[1.6]">
      <dt className="font-semibold text-ink-3">이전</dt>
      <dd className="m-0 text-ink-2">{value(before)}</dd>
      <dt className="font-semibold text-accent">지금</dt>
      <dd className="m-0 font-semibold text-ink">{value(after)}</dd>
    </dl>
  );
}
