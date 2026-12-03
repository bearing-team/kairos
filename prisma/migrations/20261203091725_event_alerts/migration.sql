-- AlterEnum
ALTER TYPE "NotificationKind" ADD VALUE 'event';

-- CreateTable
CREATE TABLE "EventAlert" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "itemKey" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "bucket" INTEGER NOT NULL,
    "notificationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventAlert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EventAlert_eventId_itemKey_date_bucket_key" ON "EventAlert"("eventId", "itemKey", "date", "bucket");

-- AddForeignKey
ALTER TABLE "EventAlert" ADD CONSTRAINT "EventAlert_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventAlert" ADD CONSTRAINT "EventAlert_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;
