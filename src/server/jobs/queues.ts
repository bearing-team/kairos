// pg-boss 큐 이름과 일정. 일정은 KST 기준 (ARCHITECTURE.md 1절)
export const QUEUES = {
  syncBizinfo: "sync-bizinfo",
  syncKstartup: "sync-kstartup",
  syncBoards: "sync-boards",
  syncEvents: "sync-events",
  scorePending: "score-pending",
  notifyDigest: "notify-digest",
  notifyDeadline: "notify-deadline",
  notifyTracking: "notify-tracking",
  notifyDue: "notify-due",
  notifyEvents: "notify-events",
  // 웹이 맡긴 응답 뒤 작업 (BACKGROUND_JOBS=queue일 때, jobs/background.ts)
  background: "background",
} as const;

export const SCHEDULES: { queue: string; cron: string }[] = [
  { queue: QUEUES.syncBizinfo, cron: "0 8 * * *" }, // 매일 08:00
  { queue: QUEUES.syncKstartup, cron: "5 8 * * *" }, // 매일 08:05
  { queue: QUEUES.syncBoards, cron: "10 8 * * *" }, // 매일 08:10 직접 연결한 게시판
  { queue: QUEUES.syncEvents, cron: "20 8 * * *" }, // 매일 08:20 등록한 행사 모음
  { queue: QUEUES.scorePending, cron: "30 9-18 * * 1-5" }, // 평일 09:30~18:30 매시, 남은 점수 대기분
  { queue: QUEUES.notifyDigest, cron: "0 9 * * 1" }, // 월요일 09:00 주간 다이제스트 (PRD F6.1)
  { queue: QUEUES.notifyDeadline, cron: "5 9 * * *" }, // 매일 09:05 마감 알림 D-7/D-3/D-1 (PRD F6.2)
  { queue: QUEUES.notifyTracking, cron: "6 9 * * *" }, // 매일 09:06 제출한 지원의 일정·결과 발표 (PRD F8.6). 마감 알림이 실패해도 따로 보낸다
  { queue: QUEUES.notifyDue, cron: "5 9 * * *" }, // 매일 09:05 요청·리뷰 기한 (하루 전·당일·하루 지남, 사람마다 하루 한 번)
  { queue: QUEUES.notifyEvents, cron: "7 9 * * *" }, // 매일 09:07 행사 신청 마감 D-3·D-1, 전날, 끝난 뒤 (PRD F7.4)
];

export const TZ = "Asia/Seoul";
