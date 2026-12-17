-- CreateEnum
CREATE TYPE "SignMarkKind" AS ENUM ('signature', 'stamp', 'corp_seal');

-- CreateEnum
CREATE TYPE "SignDocStatus" AS ENUM ('draft', 'signed');

-- CreateTable
CREATE TABLE "SignMark" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "kind" "SignMarkKind" NOT NULL,
    "ownerId" TEXT,
    "fileKey" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retiredAt" TIMESTAMP(3),

    CONSTRAINT "SignMark_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SignDoc" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileKey" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "pageCount" INTEGER,
    "status" "SignDocStatus" NOT NULL DEFAULT 'draft',
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "uploadedAt" TIMESTAMP(3),
    "removedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SignDoc_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SignPlacement" (
    "id" TEXT NOT NULL,
    "docId" TEXT NOT NULL,
    "markId" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "x" DOUBLE PRECISION NOT NULL,
    "y" DOUBLE PRECISION NOT NULL,
    "w" DOUBLE PRECISION NOT NULL,
    "h" DOUBLE PRECISION NOT NULL,
    "placedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SignPlacement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SignDocResult" (
    "id" TEXT NOT NULL,
    "docId" TEXT NOT NULL,
    "fileKey" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "signedById" TEXT,
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SignDocResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SignMarkUse" (
    "id" TEXT NOT NULL,
    "markId" TEXT NOT NULL,
    "docId" TEXT NOT NULL,
    "resultId" TEXT NOT NULL,
    "actorId" TEXT,
    "pages" INTEGER[],
    "count" INTEGER NOT NULL,
    "usedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SignMarkUse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SignMark_fileKey_key" ON "SignMark"("fileKey");

-- CreateIndex
CREATE INDEX "SignMark_companyId_kind_idx" ON "SignMark"("companyId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "SignDoc_fileKey_key" ON "SignDoc"("fileKey");

-- CreateIndex
CREATE INDEX "SignDoc_companyId_uploadedAt_idx" ON "SignDoc"("companyId", "uploadedAt");

-- CreateIndex
CREATE INDEX "SignPlacement_docId_idx" ON "SignPlacement"("docId");

-- CreateIndex
CREATE UNIQUE INDEX "SignDocResult_fileKey_key" ON "SignDocResult"("fileKey");

-- CreateIndex
CREATE INDEX "SignDocResult_docId_signedAt_idx" ON "SignDocResult"("docId", "signedAt");

-- CreateIndex
CREATE INDEX "SignMarkUse_markId_usedAt_idx" ON "SignMarkUse"("markId", "usedAt");

-- AddForeignKey
ALTER TABLE "SignMark" ADD CONSTRAINT "SignMark_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignMark" ADD CONSTRAINT "SignMark_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignMark" ADD CONSTRAINT "SignMark_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignDoc" ADD CONSTRAINT "SignDoc_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignDoc" ADD CONSTRAINT "SignDoc_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignPlacement" ADD CONSTRAINT "SignPlacement_docId_fkey" FOREIGN KEY ("docId") REFERENCES "SignDoc"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignPlacement" ADD CONSTRAINT "SignPlacement_markId_fkey" FOREIGN KEY ("markId") REFERENCES "SignMark"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignPlacement" ADD CONSTRAINT "SignPlacement_placedById_fkey" FOREIGN KEY ("placedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignDocResult" ADD CONSTRAINT "SignDocResult_docId_fkey" FOREIGN KEY ("docId") REFERENCES "SignDoc"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignDocResult" ADD CONSTRAINT "SignDocResult_signedById_fkey" FOREIGN KEY ("signedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignMarkUse" ADD CONSTRAINT "SignMarkUse_markId_fkey" FOREIGN KEY ("markId") REFERENCES "SignMark"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignMarkUse" ADD CONSTRAINT "SignMarkUse_docId_fkey" FOREIGN KEY ("docId") REFERENCES "SignDoc"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignMarkUse" ADD CONSTRAINT "SignMarkUse_resultId_fkey" FOREIGN KEY ("resultId") REFERENCES "SignDocResult"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignMarkUse" ADD CONSTRAINT "SignMarkUse_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
