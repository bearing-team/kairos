-- CreateEnum
CREATE TYPE "ReviewVerdict" AS ENUM ('approved', 'changes');

-- CreateEnum
CREATE TYPE "WorkRequestAction" AS ENUM ('sent', 'done', 'declined', 'canceled', 'reopened', 'approved', 'changes');

-- AlterTable
ALTER TABLE "WorkRequest" ADD COLUMN     "reviewedContent" JSONB,
ADD COLUMN     "roundId" TEXT,
ADD COLUMN     "verdict" "ReviewVerdict";

-- CreateTable
CREATE TABLE "ReviewRound" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "draftId" TEXT NOT NULL,
    "requestedById" TEXT,
    "message" TEXT,
    "dueAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReviewRound_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkRequestEvent" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "userId" TEXT,
    "action" "WorkRequestAction" NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkRequestEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReviewRound_applicationId_number_key" ON "ReviewRound"("applicationId", "number");

-- CreateIndex
CREATE INDEX "WorkRequestEvent_requestId_createdAt_idx" ON "WorkRequestEvent"("requestId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WorkRequest_roundId_toId_key" ON "WorkRequest"("roundId", "toId");

-- AddForeignKey
ALTER TABLE "ReviewRound" ADD CONSTRAINT "ReviewRound_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReviewRound" ADD CONSTRAINT "ReviewRound_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "Draft"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReviewRound" ADD CONSTRAINT "ReviewRound_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkRequest" ADD CONSTRAINT "WorkRequest_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "ReviewRound"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkRequestEvent" ADD CONSTRAINT "WorkRequestEvent_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "WorkRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkRequestEvent" ADD CONSTRAINT "WorkRequestEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

