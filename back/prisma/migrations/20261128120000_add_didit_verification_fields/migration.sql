ALTER TABLE "VerificationDocuments"
  ADD COLUMN "diditSessionId" TEXT,
  ADD COLUMN "diditStatus" TEXT,
  ADD COLUMN "diditConsentAt" TIMESTAMP(3),
  ADD COLUMN "diditStatusUpdatedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "VerificationDocuments_diditSessionId_key"
  ON "VerificationDocuments"("diditSessionId");
