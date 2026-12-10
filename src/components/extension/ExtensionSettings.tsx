import { Download, Laptop } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";
import { prisma } from "@/server/db";
import { listExtensionTokens } from "@/server/extension/auth";
import { clearSiteMaps, revokeExtension } from "@/app/(app)/extension/actions";
import { formatKstRelative } from "@/lib/format";
import { kstDateString } from "@/lib/kst";
import manifest from "../../../extension/manifest.json";

/** 회사 프로필 → "확장 프로그램" 탭: 설치 방법, 연결된 브라우저, 사이트별 칸 연결 */
export async function ExtensionSettings({ userId, companyId }: { userId: string; companyId: string }) {
  const now = new Date();
  const [tokens, maps] = await Promise.all([
    listExtensionTokens(userId),
    prisma.webFormMap.findMany({ where: { companyId }, orderBy: [{ host: "asc" }, { label: "asc" }], select: { host: true, label: true } }),
  ]);
  const sites = [...maps.reduce((m, x) => m.set(x.host, [...(m.get(x.host) ?? []), x.label]), new Map<string, string[]>())];
  const card = "flex flex-col gap-3 rounded-xl border border-line bg-surface p-5 md:p-6";

  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby="ext-install" className={`${card} md:flex-row md:items-start md:justify-between`}>
        <div className="flex min-w-0 flex-col gap-2">
          <h2 id="ext-install" className="m-0 text-[17px] font-semibold">
            크롬 확장 프로그램 설치
          </h2>
          <p className="m-0 text-[13px] leading-[1.6] text-ink-3">
            로그인해야 보이는 온라인 신청서를 회사 프로필·초안으로 채워요. 확장 아이콘을 누른 탭에서만 동작하고, 저장·제출은 직접 해요.
          </p>
          <ol className="m-0 flex flex-col gap-1 pl-5 text-[13px] leading-[1.7] text-ink-2">
            <li>오른쪽 버튼으로 zip을 받아 압축을 풀어요</li>
            <li>크롬 주소창에 chrome://extensions → 오른쪽 위 ‘개발자 모드’ 켜기</li>
            <li>‘압축해제된 확장 프로그램 로드’ → 푼 폴더 고르기</li>
            <li>신청 사이트에서 확장 아이콘 → ‘Kairos에 연결하기’</li>
          </ol>
          <p className="m-0 text-[12px] text-ink-3">새 버전이 나오면 같은 폴더에 덮어쓰고 chrome://extensions에서 새로고침을 눌러요.</p>
        </div>
        <div className="flex flex-none flex-col items-start gap-1.5 md:items-end">
          <a href="/downloads/kairos-extension.zip" download className={buttonClass("primary", "sm")}>
            <Download size={15} strokeWidth={2.2} aria-hidden="true" />
            확장 zip 받기
          </a>
          <span className="text-[12px] text-ink-3">버전 {manifest.version}</span>
        </div>
      </section>

      <section aria-labelledby="ext-browsers" className={card}>
        <div className="flex items-baseline gap-2">
          <h2 id="ext-browsers" className="m-0 text-[17px] font-semibold">
            연결된 브라우저
          </h2>
          <span className="text-[13px] text-ink-3">내 계정</span>
        </div>
        {tokens.length ? (
          <ul className="m-0 flex list-none flex-col p-0">
            {tokens.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 border-b border-line-inner py-3 last:border-b-0">
                <span className="flex size-9 flex-none items-center justify-center rounded-full bg-accent-soft-2 text-accent-text">
                  <Laptop size={18} strokeWidth={2} aria-hidden="true" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[14px] font-semibold">{t.label}</span>
                  <span className="text-[13px] text-ink-3">
                    {kstDateString(t.createdAt)} 연결 · {t.lastUsedAt ? `마지막 사용 ${formatKstRelative(t.lastUsedAt, now)}` : "아직 안 씀"} · 키 <span className="tracking-[0.08em]">••••{t.last4}</span> · {kstDateString(t.expiresAt)}까지
                  </span>
                </div>
                <form action={revokeExtension}>
                  <input type="hidden" name="id" value={t.id} />
                  <button type="submit" className={buttonClass("outline", "sm")}>
                    연결 끊기
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-[13px] text-ink-3">아직 연결한 브라우저가 없어요. 확장을 설치하고 아이콘에서 ‘Kairos에 연결하기’를 눌러 주세요.</p>
        )}
      </section>

      <section aria-labelledby="ext-sites" className={card}>
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 id="ext-sites" className="m-0 text-[17px] font-semibold">
            사이트별로 고쳐 둔 칸 연결
          </h2>
          <span className="text-[13px] text-ink-3">회사 공용 · 값은 저장하지 않아요</span>
        </div>
        {sites.length ? (
          <ul className="m-0 flex list-none flex-col p-0">
            {sites.map(([host, labels]) => (
              <li key={host} className="flex flex-wrap items-center gap-3 border-b border-line-inner py-2.5 last:border-b-0">
                <span className="text-[14px] font-medium">{host}</span>
                <span className="min-w-0 flex-1 truncate text-[13px] text-ink-3">
                  칸 {labels.length}개 · {labels.slice(0, 4).join(", ")}
                  {labels.length > 4 ? " …" : ""}
                </span>
                <form action={clearSiteMaps}>
                  <input type="hidden" name="host" value={host} />
                  <button type="submit" className="text-[13px] font-semibold text-accent-text hover:text-accent-hover">
                    지우기
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-[13px] text-ink-3">확장 패널에서 칸의 출처를 바꾸면 여기에 남아요. 같은 사이트에서는 다음부터 그대로 써요.</p>
        )}
      </section>
    </div>
  );
}
