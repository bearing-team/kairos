import Link from "next/link";
import { Info } from "lucide-react";
import { formatKstRelative } from "@/lib/format";
import { usesText } from "@/lib/signing";
import { activeMarks, corpSealUses, retiredCorpSeals, type MarkView } from "@/server/signing/marks";
import type { CurrentUser } from "@/server/session";
import { MarkCard } from "./MarkCard";

const meta = (m: MarkView | null, now: Date, withWho = false) => (m ? `${withWho && m.createdByName ? `${m.createdByName} · ` : ""}${formatKstRelative(m.createdAt, now)} 등록` : null);

/** 회사 프로필 → 서명·도장 탭 */
export async function SignSettings({ me }: { me: CurrentUser }) {
  const now = new Date();
  const [marks, uses, retired] = await Promise.all([activeMarks(me), corpSealUses(me), retiredCorpSeals(me)]);
  return (
    <div className="flex flex-col gap-6">
      <p className="m-0 flex items-start gap-2.5 rounded-lg border border-line bg-surface px-4 py-3 text-[14px] leading-[1.6] text-ink-2">
        <Info size={18} strokeWidth={2} aria-hidden="true" className="mt-0.5 flex-none text-ink-3" />
        <span>
          여기 넣은 서명·도장은{" "}
          <Link href="/documents" className="font-semibold text-ink underline-offset-2 hover:underline">
            문서 관리
          </Link>
          에서 PDF 위에 이미지로 찍혀요. 공동인증서 전자서명이 필요한 제출에는 쓸 수 없어요.
        </span>
      </p>

      <section aria-labelledby="my-marks" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h2 id="my-marks" className="m-0 text-[17px] font-bold">
            내 서명·도장
          </h2>
          <span className="text-[13px] text-ink-3">{me.name ?? me.email} · 나만 쓸 수 있어요</span>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <MarkCard kind="signature" mark={marks.signature} meta={meta(marks.signature, now)} />
          <MarkCard kind="stamp" mark={marks.stamp} meta={meta(marks.stamp, now)} />
        </div>
      </section>

      <section aria-labelledby="corp-seal" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h2 id="corp-seal" className="m-0 text-[17px] font-bold">
            법인 도장
          </h2>
          <span className="text-[13px] text-ink-3">구성원 누구나 쓸 수 있고, 쓸 때마다 기록돼요</span>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <MarkCard kind="corp_seal" mark={marks.corp_seal} meta={meta(marks.corp_seal, now, true)} />
            {retired ? <span className="px-1 text-[12px] text-ink-3">바꾸기 전 법인 도장 {retired}개를 보관 중이에요</span> : null}
          </div>
          <div className="flex flex-col gap-1 rounded-xl border border-line bg-surface p-5">
            <h3 className="m-0 mb-1 text-[15px] font-bold">최근 사용</h3>
            {uses.length ? (
              <ul className="m-0 flex list-none flex-col p-0">
                {uses.map((u) => (
                  <li key={u.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 border-b border-line py-3 last:border-b-0">
                    <Link href={`/documents/${u.docId}`} className="truncate text-[14px] font-semibold text-ink hover:underline">
                      {u.fileName}
                    </Link>
                    <span className="text-[12px] text-ink-3">{formatKstRelative(u.usedAt, now)}</span>
                    <span className="text-[12px] text-ink-3">
                      {u.actorName ?? "알 수 없음"} · {usesText(u.pages, u.count)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0 text-[13px] text-ink-3">아직 법인 도장으로 날인한 문서가 없어요.</p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
