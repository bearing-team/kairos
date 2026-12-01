import { FileText } from "lucide-react";
import { fileExt, isImage, viewType } from "@/lib/submissionFiles";

/** 결과 안내문 미리보기. 누르면 이미지·PDF는 새 탭에서 열고, 나머지는 받는다 */
export function NoticePreview({ file, className = "" }: { file: { id: string; fileName: string }; className?: string }) {
  const href = `/api/submission-files/${file.id}`;
  const viewable = viewType(file.fileName) !== null;
  return (
    <a
      href={viewable ? `${href}?view=1` : href}
      target={viewable ? "_blank" : undefined}
      rel={viewable ? "noreferrer" : undefined}
      aria-label={`${file.fileName} ${viewable ? "크게 보기" : "받기"}`}
      className={`flex items-center justify-center overflow-hidden bg-surface-subtle ${className}`}
    >
      {isImage(file.fileName) ? (
        // 로그인한 같은 회사만 볼 수 있는 주소라 next/image로 최적화하지 않는다
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`${href}?view=1`} alt="" loading="lazy" decoding="async" className="size-full object-cover object-top" />
      ) : (
        <span className="flex flex-col items-center gap-2 text-[13px] font-semibold text-ink-3">
          <FileText size={28} strokeWidth={1.8} aria-hidden="true" />
          {fileExt(file.fileName).toUpperCase()}
        </span>
      )}
    </a>
  );
}
