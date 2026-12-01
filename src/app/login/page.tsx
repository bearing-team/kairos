import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthForm } from "@/components/auth/AuthForm";
import { AuthShowcase } from "@/components/auth/AuthShowcase";
import { AUTH_COPY, type AuthMode } from "@/components/auth/copy";
import { Brand, CONTAINER, PRESS } from "@/components/landing/ui";
import { nextPath } from "@/lib/routes";
import { currentUser } from "@/server/session";
import "../(landing)/landing.css";

export const metadata = { title: "로그인 · Kairos" };

type SP = Promise<{ mode?: string; next?: string }>;

/** 로그인·회원가입(?mode=signup). 소개 페이지와 같은 색·글자를 쓴다 (DESIGN.md 5.10) */
export default function LoginPage({ searchParams }: { searchParams: SP }) {
  return (
    <div className="landing">
      {/* .landing의 배경이 유틸리티보다 우선이라 그라데이션은 안쪽에 둔다 */}
      <div className="flex min-h-dvh flex-col bg-linear-to-b/srgb from-landing-hero-from to-landing-bg">
        <header className={`${CONTAINER} flex h-[84px] flex-none items-center`}>
          <Link href="/" aria-label="Kairos 소개 페이지로" className={`flex min-h-11 items-center rounded-sm ${PRESS}`}>
            <Brand />
          </Link>
        </header>
        <main className={`${CONTAINER} flex flex-1 items-start justify-center gap-16 pt-2 pb-12 md:items-center md:pb-16 xl:justify-between`}>
          {/* 로그인인지 가입인지는 요청이 와야 알 수 있어, 그 전에는 빈 카드로 자리만 잡아 둔다 */}
          <Suspense fallback={<div aria-hidden="true" className={`${CARD} min-h-[440px] xl:ml-auto`} />}>
            <LoginContent searchParams={searchParams} />
          </Suspense>
        </main>
      </div>
    </div>
  );
}

const CARD = "w-full max-w-[460px] flex-none rounded-[28px] bg-white px-6 py-8 shadow-landing md:p-10";

async function LoginContent({ searchParams }: { searchParams: SP }) {
  await connection();
  const { mode: rawMode, next: rawNext } = await searchParams;
  const next = nextPath(rawNext);
  if (await currentUser()) redirect(next);
  const mode: AuthMode = rawMode === "signup" ? "signup" : "login";
  const { title, lead } = AUTH_COPY[mode];
  return (
    <>
      <AuthShowcase mode={mode} />
      <div className={`${CARD} flex flex-col gap-7`}>
        <div className="flex flex-col gap-2">
          <h1 className="m-0 text-[30px] leading-[1.3] font-bold tracking-[-0.035em] text-landing-ink">{title}</h1>
          <p className="m-0 text-balance text-[15px] leading-[1.7] text-landing-body xl:hidden">{lead}</p>
        </div>
        <AuthForm key={mode} mode={mode} next={next} />
      </div>
    </>
  );
}
