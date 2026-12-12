import { Suspense } from "react";
import { ConnectExtension } from "@/components/extension/ConnectExtension";
import { companyOf } from "@/server/company";
import { allowedExtensionOrigins } from "@/server/extension/auth";
import { requireUser } from "@/server/session";

export const metadata = { title: "확장 프로그램 연결 · Kairos" };

/** 확장 패널의 "Kairos에 연결하기"가 여는 화면. 로그인 안 했으면 requireUser()가 /login으로 보낸다 */
export default function ExtensionConnectPage() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-10">
      <div className="w-full max-w-[440px] rounded-2xl border border-line bg-surface px-6 py-8 shadow-card md:px-8">
        <Suspense fallback={<div className="h-[280px]" aria-busy="true" />}>
          <Connect />
        </Suspense>
      </div>
    </div>
  );
}

async function Connect() {
  const me = await requireUser();
  const company = await companyOf(me.companyId);
  const ids = allowedExtensionOrigins().map((o) => o.replace("chrome-extension://", ""));
  return <ConnectExtension extensionIds={ids} companyName={company.name} userName={me.name} />;
}
