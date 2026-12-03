-- CreateEnum
CREATE TYPE "EventFit" AS ENUM ('good', 'maybe', 'low');

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "fitAt" TIMESTAMP(3),
ADD COLUMN     "fitChecks" TEXT[],
ADD COLUMN     "fitClaimedAt" TIMESTAMP(3),
ADD COLUMN     "fitError" TEXT,
ADD COLUMN     "fitHash" TEXT,
ADD COLUMN     "fitLevel" "EventFit",
ADD COLUMN     "fitModel" TEXT,
ADD COLUMN     "fitOption" TEXT,
ADD COLUMN     "fitPromptVersion" TEXT,
ADD COLUMN     "fitReasons" TEXT[];
