"use client";

import Link from "next/link";
import { useActionState } from "react";
import { login, signup, type AuthState } from "@/app/login/actions";
import { submitWith } from "@/components/form/useFormAction";
import { PRESS } from "@/components/landing/ui";
import { HOME_PATH } from "@/lib/routes";
import { AuthField } from "./AuthField";
import type { AuthMode } from "./copy";

export function AuthForm({ mode, next }: { mode: AuthMode; next: string }) {
  const isSignup = mode === "signup";
  const [state, action, pending] = useActionState<AuthState, FormData>(isSignup ? signup : login, null);
  const e = state?.errors ?? {};
  const q = next !== HOME_PATH ? `&next=${encodeURIComponent(next)}` : "";

  return (
    <form action={action} onSubmit={submitWith(action)} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="next" value={next} />
      {state?.message ? (
        <p role="alert" className="m-0 rounded-[14px] bg-[var(--status-review-bg)] px-4 py-3 text-[14px] leading-[1.6] text-urgent-text">
          {state.message}
        </p>
      ) : null}

      {isSignup ? <AuthField label="이름" name="name" autoComplete="name" required error={e.name} /> : null}
      <AuthField label="이메일" name="email" type="email" autoComplete="email" required error={e.email} />
      <AuthField
        label="비밀번호"
        name="password"
        type="password"
        autoComplete={isSignup ? "new-password" : "current-password"}
        required
        help={isSignup ? "8자 이상" : undefined}
        error={e.password}
      />
      {isSignup ? (
        <AuthField
          label="소속 회사"
          name="company"
          autoComplete="organization"
          required
          placeholder="예: 베어링(주)"
          help="회사 프로필에 등록된 이름을 넣어 주세요. (주)나 띄어쓰기는 달라도 괜찮아요"
          error={e.company}
        />
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className={`mt-1 flex h-[52px] w-full items-center justify-center rounded-full border-0 bg-landing-point px-6 text-[16px] font-semibold text-white hover:bg-landing-point-hover disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100 ${PRESS}`}
      >
        {pending ? (isSignup ? "가입하는 중" : "로그인하는 중") : isSignup ? "가입하고 시작하기" : "로그인"}
      </button>

      <p className="m-0 flex items-center justify-center gap-1 text-[14px] text-landing-sub">
        {isSignup ? "이미 계정이 있나요?" : "처음이신가요?"}
        <Link
          href={`/login?mode=${isSignup ? "login" : "signup"}${q}`}
          className={`flex min-h-11 items-center rounded-sm px-1 font-semibold text-landing-point-text hover:text-landing-ink ${PRESS}`}
        >
          {isSignup ? "로그인" : "회원가입"}
        </Link>
      </p>
    </form>
  );
}
