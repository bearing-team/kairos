/** 폼을 고쳤지만 아직 저장하지 않았을 때 저장 버튼 옆 한 줄 */
export function UnsavedNote() {
  return (
    <p role="status" className="m-0 text-[13px] font-semibold text-ink-2">
      저장하지 않은 변경이 있어요
    </p>
  );
}
