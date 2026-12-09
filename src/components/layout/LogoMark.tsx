import { KairosMark } from "@/components/ui/KairosMark";

/** 사이드바 로고: 보라 타일 + 흰 열린 고리와 점 (모서리는 앱 아이콘과 같은 비율 13/48) */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <div
      className="flex flex-none items-center justify-center bg-accent"
      style={{ width: size, height: size, borderRadius: (size * 13) / 48 }}
    >
      <KairosMark size={size} ring="#FFFFFF" dot="#FFFFFF" />
    </div>
  );
}
