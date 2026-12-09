/** 보라 원 + 세 줄 마크 (랜딩과 같은 포인트 색) */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <div className="flex flex-none items-center justify-center rounded-full bg-accent" style={{ width: size, height: size }}>
      <svg
        width={size * 0.53}
        height={size * 0.53}
        viewBox="0 0 24 24"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M4 7h16M4 12h10M4 17h6" />
      </svg>
    </div>
  );
}
