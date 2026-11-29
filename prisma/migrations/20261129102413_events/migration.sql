-- CreateEnum
CREATE TYPE "EventStatus" AS ENUM ('pending', 'going', 'registered', 'attended', 'skipped');

-- CreateEnum
CREATE TYPE "EventOptionKind" AS ENUM ('visit', 'booth', 'meeting', 'pitch', 'other');

-- CreateTable
CREATE TABLE "Event" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "organizer" TEXT,
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "dateText" TEXT,
    "venue" TEXT,
    "region" TEXT,
    "target" TEXT,
    "summary" TEXT,
    "url" TEXT,
    "sourceText" TEXT,
    "checks" TEXT[],
    "dedupeKey" TEXT NOT NULL,
    "status" "EventStatus" NOT NULL DEFAULT 'pending',
    "attendeeIds" TEXT[],
    "memo" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventOption" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "kind" "EventOptionKind" NOT NULL DEFAULT 'other',
    "label" TEXT NOT NULL,
    "applyEnd" TIMESTAMP(3),
    "applyText" TEXT,
    "applyUrl" TEXT,
    "note" TEXT,
    "selected" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventLog" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "from" "EventStatus",
    "to" "EventStatus" NOT NULL,
    "reason" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Event_companyId_status_startDate_idx" ON "Event"("companyId", "status", "startDate");

-- CreateIndex
CREATE UNIQUE INDEX "Event_companyId_dedupeKey_key" ON "Event"("companyId", "dedupeKey");

-- CreateIndex
CREATE INDEX "EventOption_eventId_order_idx" ON "EventOption"("eventId", "order");

-- CreateIndex
CREATE INDEX "EventLog_eventId_createdAt_idx" ON "EventLog"("eventId", "createdAt");

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventOption" ADD CONSTRAINT "EventOption_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventLog" ADD CONSTRAINT "EventLog_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventLog" ADD CONSTRAINT "EventLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
