-- AlterEnum
ALTER TYPE "ApplicationStatus" ADD VALUE 'applying';

-- AlterTable
ALTER TABLE "RequiredDoc" ADD COLUMN     "assigneeId" TEXT,
ADD COLUMN     "readyAt" TIMESTAMP(3),
ADD COLUMN     "readyById" TEXT;
