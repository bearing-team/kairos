import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "ink" | "soft" | "outline";
type Size = "lg" | "md" | "sm";

const VARIANT: Record<Variant, string> = {
  // 주요 버튼은 잉크. 보라는 데이터 표시(링·막대·활성)에만 쓴다 (DESIGN.md 2절)
  primary: "bg-ink-button text-white font-semibold hover:bg-ink-button-hover",
  ink: "bg-ink-button text-white font-semibold hover:bg-ink-button-hover",
  soft: "bg-soft-button text-ink font-semibold hover:bg-surface-sunken",
  outline: "border border-line-strong bg-surface text-ink font-semibold hover:bg-row-hover",
};

const SIZE: Record<Size, string> = {
  lg: "h-12 px-6 text-[15px]",
  md: "h-11 px-5 text-[14px]",
  sm: "h-9 px-4 text-[13px]",
};

/** DESIGN.md 4절 Button. 화면당 주요 버튼 1개 + 보조 최대 1개 */
export function buttonClass(variant: Variant = "primary", size: Size = "md", extra = "") {
  return [
    "inline-flex items-center justify-center gap-2 rounded-full whitespace-nowrap",
    "transition-[background-color,transform] duration-[120ms] ease-brand active:scale-[0.98]",
    "disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100",
    VARIANT[variant],
    SIZE[size],
    extra,
  ].join(" ");
}

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return <button type={type} className={buttonClass(variant, size, className)} {...props} />;
}
