"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/session";
import { describeSend, sendDeadlineAlerts, sendDigest, sendDueReminders, sendEventAlerts, sendTrackingAlerts } from "@/server/notify/run";

const SEND = { digest: sendDigest, deadline: sendDeadlineAlerts, tracking: sendTrackingAlerts, due: sendDueReminders, events: sendEventAlerts };
export type NotifyKind = keyof typeof SEND;
export type NotifyState = { ok: boolean; message: string } | null;

/** 알림 탭의 "지금 보내기" (수동 발송) */
export async function sendNotificationNow(kind: NotifyKind, _prev: NotifyState): Promise<NotifyState> {
  const user = await requireUser();
  if (!Object.hasOwn(SEND, kind)) return { ok: false, message: "알림 종류를 확인해 주세요" };
  const r = await SEND[kind]({ manual: true, userId: user.id });
  revalidatePath("/company");
  return { ok: r.sent || r.reason === "nothing", message: describeSend(r) };
}
