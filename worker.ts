// pg-boss 워커 엔트리: pnpm worker
import "dotenv/config";
import { ensureSecrets } from "@/server/secrets";
import PgBoss from "pg-boss";
import { pgSsl } from "@/server/dbSsl";
import { QUEUES, SCHEDULES, TZ } from "@/server/jobs/queues";
import { SOURCE_LABEL, syncSource, type ApiSource } from "@/server/sources/sync";
import { describeMatch, matchAfterSync } from "@/server/matching/pipeline";
import { checkAllEventSources, describeEventCheck } from "@/server/events/sources";
import { describeEventScore, scorePendingEvents } from "@/server/events/fit";
import { checkAllBoards } from "@/server/sources/boards";
import { describeSend, sendDeadlineAlerts, sendDigest, sendDueReminders, sendEventAlerts, sendTrackingAlerts } from "@/server/notify/run";
import { describeJob, runJob, type BackgroundJob } from "@/server/jobs/handlers";
import { healthUrl, KEEP_WARM_MS, startKeepWarm } from "@/server/jobs/keepWarm";

async function main() {
  // 풀러를 거치지 않는 직접 주소가 있으면 그쪽으로 (pg-boss는 오래 붙어 있는 연결을 쓴다)
  const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL!;
  const boss = new PgBoss({ connectionString, ssl: pgSsl(connectionString), schema: "pgboss" });
  boss.on("error", (e) => console.error("[pg-boss]", e));
  await boss.start();

  for (const q of Object.values(QUEUES)) await boss.createQueue(q);
  // 작업마다 화면에서 넣은 연결 키를 다시 읽는다 (웹에서 바꾼 키가 워커를 재시작하지 않아도 반영되게)
  const work = (queue: string, fn: () => Promise<void>) =>
    boss.work(queue, async () => {
      await ensureSecrets(true);
      await fn();
    });
  for (const s of SCHEDULES) await boss.schedule(s.queue, s.cron, {}, { tz: TZ });

  const syncHandler = (source: ApiSource) => async () => {
    const r = await syncSource(source);
    const label = SOURCE_LABEL[source];
    if (r.ok) console.log(`[sync] ${label}: ${r.fetched}건, 새 ${r.created}, 변경 ${r.updated}`);
    else console.log(`[sync] ${label}: ${r.skipped ? "건너뜀" : "실패"} — ${r.error}`);
    if (r.ok) console.log(`[match] ${describeMatch(await matchAfterSync())}`);
  };
  await work(QUEUES.syncBizinfo, syncHandler("bizinfo"));
  await work(QUEUES.syncKstartup, syncHandler("kstartup"));
  await work(QUEUES.syncBoards, async () => {
    const rs = await checkAllBoards();
    for (const r of rs) console.log(`[board] ${r.name}: ${r.ok ? r.note : r.skipped ? `건너뜀 — ${r.note}` : `실패 — ${r.error}`}`);
    if (rs.some((r) => r.created)) console.log(`[match] ${describeMatch(await matchAfterSync())}`);
  });
  await work(QUEUES.syncEvents, async () => {
    for (const r of await checkAllEventSources()) console.log(`[event] ${describeEventCheck(r)}`);
    console.log(`[event-score] ${describeEventScore(await scorePendingEvents())}`);
  });
  // 점수 대기분을 조금씩 소화 (한 번에 SCORE_MAX_PER_RUN개)
  await work(QUEUES.scorePending, async () => {
    console.log(`[score] ${describeMatch(await matchAfterSync())}`);
    const ev = await scorePendingEvents(); // 행사 추천 남은 것 (하루 상한 안에서)
    if (ev.scored || ev.failed) console.log(`[event-score] ${describeEventScore(ev)}`);
  });

  await work(QUEUES.notifyDigest, async () => console.log(`[digest] ${describeSend(await sendDigest())}`));
  await work(QUEUES.notifyDeadline, async () => console.log(`[deadline] ${describeSend(await sendDeadlineAlerts())}`));
  await work(QUEUES.notifyTracking, async () => console.log(`[tracking] ${describeSend(await sendTrackingAlerts())}`));
  await work(QUEUES.notifyDue, async () => console.log(`[due] ${describeSend(await sendDueReminders())}`));
  await work(QUEUES.notifyEvents, async () => console.log(`[events] ${describeSend(await sendEventAlerts())}`));

  // 웹(Amplify)이 맡긴 응답 뒤 작업: 초안·점수·게시판 확인·리뷰 요청. 초안이 오래 걸려도 다른 작업이 밀리지 않게 2개씩
  const BACKGROUND_SLOTS = 2;
  for (let i = 0; i < BACKGROUND_SLOTS; i++) {
    await boss.work<BackgroundJob>(QUEUES.background, { pollingIntervalSeconds: 2 }, async ([job]) => {
      await ensureSecrets(true);
      const t = Date.now();
      try {
        await runJob(job.data);
        console.log(`[background] ${describeJob(job.data)} 끝 (${Math.round((Date.now() - t) / 1000)}초)`);
      } catch (e) {
        console.error(`[background] ${describeJob(job.data)} 실패`, e);
        throw e;
      }
    });
  }

  console.log(`워커 시작: ${SCHEDULES.map((s) => `${s.queue}@${s.cron}`).join(", ")} (${TZ})`);

  // 배포된 웹이 꺼지지 않게 주기적으로 부른다 (로컬 주소면 하지 않음)
  const warmUrl = healthUrl();
  const stopKeepWarm = warmUrl ? startKeepWarm(warmUrl) : null;
  console.log(warmUrl ? `[keep-warm] ${KEEP_WARM_MS / 60_000}분마다 ${warmUrl}` : "[keep-warm] 안 함 (APP_BASE_URL이 https 주소가 아님)");

  const shutdown = async () => {
    stopKeepWarm?.();
    await boss.stop({ graceful: true });
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
