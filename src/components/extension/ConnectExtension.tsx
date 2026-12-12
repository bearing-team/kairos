"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";
import { KairosMark } from "@/components/ui/KairosMark";
import { connectExtension } from "@/app/(app)/extension/actions";
import type { ConnectMessage } from "@/lib/extension";

type ChromeRuntime = { sendMessage: (id: string, msg: unknown, cb: (res: unknown) => void) => void; lastError?: { message?: string } };
const runtime = () => (globalThis as unknown as { chrome?: { runtime?: ChromeRuntime } }).chrome?.runtime;

/** 토큰을 확장에 넘긴다 (manifest externally_connectable에 Kairos 주소가 있어야 chrome.runtime이 보인다) */
function sendToExtension(extensionId: string, msg: ConnectMessage): Promise<boolean> {
  return new Promise((resolve) => {
    const rt = runtime();
    if (!rt?.sendMessage) return resolve(false);
    try {
      rt.sendMessage(extensionId, msg, (res) => resolve(!rt.lastError && !!(res as { ok?: boolean } | undefined)?.ok));
    } catch {
      resolve(false);
    }
  });
}

export function ConnectExtension({ extensionIds, companyName, userName }: { extensionIds: string[]; companyName: string; userName: string | null }) {
  const [state, setState] = useState<"idle" | "done" | "missing">("idle");
  const [pending, start] = useTransition();

  const connect = () =>
    start(async () => {
      // 확장이 없으면 토큰을 만들지 않는다
      if (!runtime()?.sendMessage) return setState("missing");
      const { token, user } = await connectExtension(navigator.userAgent);
      for (const id of extensionIds) {
        if (await sendToExtension(id, { type: "kairos-connect", token, baseUrl: location.origin, user })) return setState("done");
      }
      setState("missing");
    });

  if (state === "done") {
    return (
      <div role="status" className="flex flex-col items-center gap-3 text-center">
        <CheckCircle2 size={40} strokeWidth={1.8} className="text-ready" aria-hidden="true" />
        <h1 className="m-0 text-[22px] leading-[1.4] font-semibold">연결했어요</h1>
        <p className="m-0 text-[14px] leading-[1.6] text-ink-2">이 탭을 닫고 신청 사이트에서 Kairos 확장 아이콘을 눌러 주세요.</p>
        <Link href="/company?tab=extension" className="text-[13px] font-semibold text-accent-text">
          연결된 브라우저 보기
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <KairosMark size={48} ring="var(--color-accent)" dot="var(--color-accent)" />
      <h1 className="m-0 text-[22px] leading-[1.4] font-semibold">
        이 브라우저의 확장 프로그램을
        <br />
        연결할까요?
      </h1>
      <p className="m-0 text-[14px] leading-[1.6] text-ink-2">
        {companyName} · {userName ?? "내 계정"}으로 연결해요.
        <br />
        확장은 회사 프로필·회사 자료·초안을 읽고, 칸 연결만 저장할 수 있어요.
        <br />
        신청 사이트의 비밀번호는 받지 않아요.
      </p>
      {state === "missing" ? (
        <p role="alert" className="m-0 rounded-lg bg-[var(--status-review-bg)] px-4 py-3 text-[13px] text-urgent-text">
          이 브라우저에서 Kairos 확장을 찾지 못했어요. 확장을 설치한 크롬에서 다시 열어 주세요.{" "}
          <Link href="/company?tab=extension" className="font-semibold underline underline-offset-2">
            설치 방법
          </Link>
        </p>
      ) : null}
      <button type="button" onClick={connect} disabled={pending} className={buttonClass("primary", "md", "mt-2 w-full max-w-[320px]")}>
        {pending ? "연결하는 중…" : "연결"}
      </button>
      <Link href="/home" className="text-[13px] text-ink-2 hover:text-ink">
        취소
      </Link>
    </div>
  );
}
