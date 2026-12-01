"use client";

import { useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";
import { PRESS } from "@/components/landing/ui";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "name"> & { name: string; label: string; help?: string; error?: string };

/** 로그인·회원가입 입력칸 (소개 페이지 색). 비밀번호는 입력한 값을 잠깐 볼 수 있다 */
export function AuthField({ label, name, help, error, type = "text", ...props }: Props) {
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";
  const note = error ?? help;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={name} className="text-[14px] font-semibold text-landing-ink">
        {label}
      </label>
      <div className="relative">
        <input
          id={name}
          name={name}
          type={isPassword && shown ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? `${name}-note` : undefined}
          className={`h-[52px] w-full rounded-[14px] border border-landing-field bg-white pl-4 text-[16px] text-landing-ink placeholder:text-landing-strip hover:border-landing-point-line focus-visible:border-landing-point-text aria-[invalid=true]:border-urgent ${isPassword ? "pr-14" : "pr-4"}`}
          {...props}
        />
        {isPassword ? (
          <button
            type="button"
            aria-label={shown ? "비밀번호 숨기기" : "비밀번호 보기"}
            onClick={() => setShown((v) => !v)}
            className={`absolute top-1 right-1 flex size-11 items-center justify-center rounded-[10px] border-0 bg-transparent text-landing-sub hover:text-landing-point-text ${PRESS}`}
          >
            {shown ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
          </button>
        ) : null}
      </div>
      {note ? (
        <p id={`${name}-note`} className={`m-0 text-balance text-[13px] leading-[1.5] ${error ? "text-urgent-text" : "text-landing-sub"}`}>
          {note}
        </p>
      ) : null}
    </div>
  );
}
