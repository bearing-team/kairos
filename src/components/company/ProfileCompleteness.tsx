import Link from "next/link";
import { Check } from "lucide-react";
import type { ProfileCheck, ProfileCompleteness as Completeness } from "@/lib/companyProfile";

const SHOWN = 3;

/** 기본 정보 탭 위: 매칭 자격·초안 근거·신청서 인적사항별로 무엇이 비었고, 비우면 무슨 일이 생기는지 */
export function ProfileCompleteness({ data }: { data: Completeness }) {
  const done = data.filled === data.total;
  return (
    <section aria-labelledby="completeness-title" className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-6 md:p-8">
      <div className="flex flex-col gap-1">
        <h2 id="completeness-title" className="m-0 text-[17px] leading-[1.45] font-bold">
          {done ? "매칭과 초안에 쓰는 정보를 다 채웠어요" : `매칭과 초안에 쓰는 정보 ${data.filled}/${data.total}`}
        </h2>
        <p className="m-0 text-[14px] leading-[1.6] text-ink-3">
          {done
            ? "값이 바뀌면 여기서 고쳐 주세요. 초안은 이 정보에 없는 숫자·실적을 지어내지 않아요."
            : "초안은 여기 없는 숫자·실적을 지어내지 않고 【확인 필요】로 남겨요. 빈 항목을 누르면 그 칸으로 가요."}
        </p>
      </div>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {data.groups.map((g) => {
          const missing = g.checks.filter((c) => !c.filled);
          return (
            <div key={g.key} className="flex flex-col gap-3">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="m-0 text-[15px] font-bold">{g.label}</h3>
                <span className="text-[13px] font-semibold text-ink-2">
                  {g.filled}/{g.total}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label={`${g.label} 채움`}
                aria-valuemin={0}
                aria-valuemax={g.total}
                aria-valuenow={g.filled}
                className="h-1.5 overflow-hidden rounded-full bg-track"
              >
                <div className="h-full rounded-full bg-accent" style={{ width: `${(g.filled / g.total) * 100}%` }} />
              </div>
              <p className="m-0 text-[13px] leading-[1.5] text-ink-3">{g.help}</p>
              {missing.length ? (
                <>
                  <MissingList items={missing.slice(0, SHOWN)} />
                  {missing.length > SHOWN ? (
                    <details className="group">
                      <summary className="w-fit cursor-pointer list-none text-[13px] font-semibold text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden">
                        <span className="group-open:hidden">빈 항목 {missing.length - SHOWN}개 더 보기</span>
                        <span className="hidden group-open:inline">접기</span>
                      </summary>
                      <div className="pt-2">
                        <MissingList items={missing.slice(SHOWN)} />
                      </div>
                    </details>
                  ) : null}
                </>
              ) : (
                <p className="m-0 flex items-center gap-1.5 text-[13px] font-semibold text-[var(--status-submitted-fg)]">
                  <Check size={16} strokeWidth={2.2} aria-hidden="true" />
                  다 채웠어요
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function MissingList({ items }: { items: ProfileCheck[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {items.map((c) => (
        <li key={c.key} className="flex flex-col">
          <Link href={c.href} className="w-fit text-[14px] font-semibold text-accent hover:text-accent-hover">
            {c.label} 채우기
          </Link>
          <span className="text-[12px] leading-[1.5] text-ink-3">{c.missing}</span>
        </li>
      ))}
    </ul>
  );
}
