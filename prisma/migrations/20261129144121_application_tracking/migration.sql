-- CreateEnum
CREATE TYPE "StepKind" AS ENUM ('document', 'presentation', 'site', 'agreement', 'other');

-- CreateEnum
CREATE TYPE "StepState" AS ENUM ('pending', 'passed', 'failed', 'done', 'canceled');

-- CreateEnum
CREATE TYPE "TrackingLogKind" AS ENUM ('change', 'memo');

-- AlterEnum
ALTER TYPE "ApplicationStatus" ADD VALUE 'withdrawn';

-- AlterTable
ALTER TABLE "Announcement" ADD COLUMN     "recordOnly" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "agencyContact" TEXT,
ADD COLUMN     "awardText" TEXT,
ADD COLUMN     "finalResultDate" TIMESTAMP(3),
ADD COLUMN     "finalResultText" TEXT,
ADD COLUMN     "lessonNote" TEXT,
ADD COLUMN     "receiptNo" TEXT,
ADD COLUMN     "resultAt" TIMESTAMP(3),
ADD COLUMN     "submitMethod" TEXT,
ADD COLUMN     "submittedById" TEXT,
ADD COLUMN     "trackingVersion" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "ApplicationStep" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "kind" "StepKind" NOT NULL,
    "label" TEXT NOT NULL,
    "eventDate" TIMESTAMP(3),
    "eventTime" TEXT,
    "eventText" TEXT,
    "place" TEXT,
    "url" TEXT,
    "resultDate" TIMESTAMP(3),
    "resultText" TEXT,
    "state" "StepState" NOT NULL DEFAULT 'pending',
    "attendeeIds" TEXT[],
    "memo" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApplicationStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrackingLog" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "kind" "TrackingLogKind" NOT NULL,
    "text" TEXT NOT NULL,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrackingLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ApplicationStep_applicationId_order_idx" ON "ApplicationStep"("applicationId", "order");

-- CreateIndex
CREATE INDEX "TrackingLog_applicationId_createdAt_idx" ON "TrackingLog"("applicationId", "createdAt");

-- AddForeignKey
ALTER TABLE "ApplicationStep" ADD CONSTRAINT "ApplicationStep_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackingLog" ADD CONSTRAINT "TrackingLog_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackingLog" ADD CONSTRAINT "TrackingLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
