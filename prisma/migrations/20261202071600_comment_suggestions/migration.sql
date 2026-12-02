-- AlterTable
ALTER TABLE "ReviewComment" ADD COLUMN     "appliedAt" TIMESTAMP(3),
ADD COLUMN     "appliedById" TEXT,
ADD COLUMN     "suggestion" TEXT,
ADD COLUMN     "suggestionBase" TEXT;

-- AddForeignKey
ALTER TABLE "ReviewComment" ADD CONSTRAINT "ReviewComment_appliedById_fkey" FOREIGN KEY ("appliedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
