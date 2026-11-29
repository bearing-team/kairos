"use client";

import { checkBoardNow, deleteBoard, setBoardEnabled } from "@/app/(app)/announcements/sources/actions";
import { SourceActions, type SourceActionsProps } from "./SourceActions";

export function BoardActions(props: SourceActionsProps) {
  return <SourceActions {...props} check={checkBoardNow} setEnabled={setBoardEnabled} remove={deleteBoard} kept="이미 가져온 공고는 남아요." />;
}
