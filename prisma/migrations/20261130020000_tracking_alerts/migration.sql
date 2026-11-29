-- AlterEnum
ALTER TYPE "NotificationKind" ADD VALUE 'tracking';

-- CreateTable
CREATE TABLE "TrackingAlert" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "itemKey" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "bucket" INTEGER NOT NULL,
    "notificationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrackingAlert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TrackingAlert_applicationId_itemKey_date_bucket_key" ON "TrackingAlert"("applicationId", "itemKey", "date", "bucket");

-- AddForeignKey
ALTER TABLE "TrackingAlert" ADD CONSTRAINT "TrackingAlert_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackingAlert" ADD CONSTRAINT "TrackingAlert_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;
