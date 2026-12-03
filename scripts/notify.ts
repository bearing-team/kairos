// pnpm notify <digest|deadline|tracking|due|events> [--dry-run]
//   digest   주간 다이제스트를 지금 보낸다 (수동 발송이라 같은 주 중복 방지에 걸리지 않음)
//   deadline 오늘 보낼 마감 알림(D-7/D-3/D-1)을 보낸다 (이미 보낸 구간은 빼고)
//   tracking 오늘 보낼 지원 일정 알림을 보낸다 (이미 보낸 날짜·구간은 빼고)
//   due      오늘 보낼 요청·리뷰 기한 알림을 보낸다 (오늘 이미 보낸 사람은 빼고)
//   events   오늘 보낼 행사 알림(신청 마감 D-3·D-1, 전날, 끝난 뒤)을 보낸다 (이미 보낸 날짜·구간은 빼고)
//   --dry-run  보내지 않고 메시지만 출력
import "dotenv/config";
import { ensureSecrets } from "@/server/secrets";
import { prisma } from "@/server/db";
import { describeSend, sendDeadlineAlerts, sendDigest, sendDueReminders, sendEventAlerts, sendTrackingAlerts } from "@/server/notify/run";

async function main() {
  await ensureSecrets(true); // 화면에서 넣은 연결 키
  const kind = process.argv[2];
  const dryRun = process.argv.includes("--dry-run");
  const send = { digest: sendDigest, deadline: sendDeadlineAlerts, tracking: sendTrackingAlerts, due: sendDueReminders, events: sendEventAlerts }[kind ?? ""];
  if (!send) throw new Error("사용법: pnpm notify <digest|deadline|tracking|due|events> [--dry-run]");
  const r = await send({ dryRun, manual: true });
  if (r.text) console.log(`${r.text}\n`);
  console.log(`→ ${describeSend(r)}`);
  if (!r.sent && r.reason === "error") process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
