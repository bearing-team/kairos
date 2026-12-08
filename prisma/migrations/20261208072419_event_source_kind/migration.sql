-- CreateEnum
CREATE TYPE "EventSourceKind" AS ENUM ('page', 'bizinfo_api');

-- AlterTable
ALTER TABLE "EventSource" ADD COLUMN     "kind" "EventSourceKind" NOT NULL DEFAULT 'page';
