"use client";

import { checkEventSourceNow, deleteEventSource, setEventSourceEnabled } from "@/app/(app)/events/sources/actions";
import { SourceActions, type SourceActionsProps } from "@/components/sources/SourceActions";

export function EventSourceActions(props: SourceActionsProps) {
  return <SourceActions {...props} check={checkEventSourceNow} setEnabled={setEventSourceEnabled} remove={deleteEventSource} kept="이미 가져온 행사는 남아요." />;
}
