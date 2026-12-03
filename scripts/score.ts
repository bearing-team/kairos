// pnpm score [개수|all] — 하드필터를 다시 돌리고 점수 대기 공고를 매긴다 (기본 SCORE_MAX_PER_RUN, 30)
// pnpm score events      — 검토 전 행사 추천을 지금 만든다 (하루 상한 EVENT_SCORE_MAX_PER_DAY, 20)
import "dotenv/config";
import { ensureSecrets } from "@/server/secrets";
import { prisma } from "@/server/db";
import { describeMatch } from "@/server/matching/pipeline";
import { refreshMatches, scorePending } from "@/server/matching/run";
import { describeEventScore, scorePendingEvents } from "@/server/events/fit";

async function main() {
  await ensureSecrets(true); // 화면에서 넣은 연결 키
  const arg = process.argv[2];
  if (arg === "events") {
    console.log(describeEventScore(await scorePendingEvents({ retryFailed: true })));
    return;
  }
  const limit = arg === "all" ? 100_000 : arg ? Number(arg) : undefined;
  if (limit !== undefined && !(limit >= 0)) throw new Error("개수는 숫자 또는 all");
  const refresh = await refreshMatches();
  const score = await scorePending({ limit });
  console.log(describeMatch({ refresh, score }));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
