-- Versement automatique des loyers aux propriétaires : numéro de réception vérifié par SMS,
-- versements suivis jusqu'à leur confirmation, interrupteur admin (coupé par défaut).

-- CreateEnum
CREATE TYPE "StatutVersement" AS ENUM ('A_VERSER', 'EN_COURS', 'VERSE', 'ECHEC');

-- AlterTable
ALTER TABLE "ConfigMonetisation" ADD COLUMN "versementsAutomatiques" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "CompteVersement" (
    "id" TEXT NOT NULL,
    "proprietaireId" TEXT NOT NULL,
    "reseau" TEXT NOT NULL,
    "reseauNom" TEXT NOT NULL,
    "pays" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "verifieLe" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompteVersement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerificationCompteVersement" (
    "id" TEXT NOT NULL,
    "proprietaireId" TEXT NOT NULL,
    "reseau" TEXT NOT NULL,
    "reseauNom" TEXT NOT NULL,
    "pays" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expireLe" TIMESTAMP(3) NOT NULL,
    "tentatives" INTEGER NOT NULL DEFAULT 0,
    "envoyeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerificationCompteVersement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VersementLoyer" (
    "id" TEXT NOT NULL,
    "proprietaireId" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "bailId" TEXT,
    "bienId" TEXT,
    "echeanceIds" TEXT[],
    "montant" INTEGER NOT NULL,
    "devise" TEXT NOT NULL,
    "statut" "StatutVersement" NOT NULL DEFAULT 'A_VERSER',
    "generation" INTEGER NOT NULL DEFAULT 1,
    "tentatives" INTEGER NOT NULL DEFAULT 0,
    "prochainEssaiLe" TIMESTAMP(3),
    "derniereErreur" TEXT,
    "reseau" TEXT,
    "numero" TEXT,
    "payoutId" TEXT,
    "envoyeLe" TIMESTAMP(3),
    "montantDebite" INTEGER,
    "montantRecu" INTEGER,
    "fraisSeek" INTEGER,
    "verseLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VersementLoyer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CompteVersement_proprietaireId_key" ON "CompteVersement"("proprietaireId");
CREATE UNIQUE INDEX "VerificationCompteVersement_proprietaireId_key" ON "VerificationCompteVersement"("proprietaireId");
CREATE UNIQUE INDEX "VersementLoyer_transactionId_key" ON "VersementLoyer"("transactionId");
CREATE UNIQUE INDEX "VersementLoyer_payoutId_key" ON "VersementLoyer"("payoutId");
CREATE INDEX "VersementLoyer_statut_prochainEssaiLe_idx" ON "VersementLoyer"("statut", "prochainEssaiLe");
CREATE INDEX "VersementLoyer_proprietaireId_createdAt_idx" ON "VersementLoyer"("proprietaireId", "createdAt");
CREATE INDEX "VersementLoyer_verseLe_idx" ON "VersementLoyer"("verseLe");

-- AddForeignKey
ALTER TABLE "CompteVersement" ADD CONSTRAINT "CompteVersement_proprietaireId_fkey" FOREIGN KEY ("proprietaireId") REFERENCES "Proprietaire"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VersementLoyer" ADD CONSTRAINT "VersementLoyer_proprietaireId_fkey" FOREIGN KEY ("proprietaireId") REFERENCES "Proprietaire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Règles que Prisma ne sait pas décrire : elles vivent uniquement dans cette migration.
ALTER TABLE "VersementLoyer" ADD CONSTRAINT "VersementLoyer_regles" CHECK (
  "montant" > 0
  -- Un versement confirmé a toujours sa date et son identifiant chez le prestataire.
  AND ("statut" <> 'VERSE' OR ("verseLe" IS NOT NULL AND "payoutId" IS NOT NULL))
);
