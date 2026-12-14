-- Abonnements propriétaires : plans gérés par l'admin, quota d'annonces actives, paiement par SasPay.

-- AlterEnum
ALTER TYPE "TypePaiement" ADD VALUE 'ABONNEMENT';

-- AlterTable
ALTER TABLE "ConfigMonetisation" ADD COLUMN "abonnementsActifs" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "quotaAnnoncesGratuites" INTEGER NOT NULL DEFAULT 3;

-- CreateTable
CREATE TABLE "PlanAbonnement" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "description" TEXT,
    "prix" INTEGER NOT NULL,
    "dureeJours" INTEGER NOT NULL,
    "quotaAnnonces" INTEGER NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlanAbonnement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AbonnementProprietaire" (
    "id" TEXT NOT NULL,
    "proprietaireId" TEXT NOT NULL,
    "planId" TEXT,
    "planNom" TEXT NOT NULL,
    "quotaAnnonces" INTEGER NOT NULL,
    "prix" INTEGER NOT NULL,
    "dateDebut" TIMESTAMP(3) NOT NULL,
    "dateFin" TIMESTAMP(3) NOT NULL,
    "transactionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AbonnementProprietaire_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlanAbonnement_nom_key" ON "PlanAbonnement"("nom");
CREATE UNIQUE INDEX "AbonnementProprietaire_transactionId_key" ON "AbonnementProprietaire"("transactionId");
CREATE INDEX "AbonnementProprietaire_proprietaireId_dateFin_idx" ON "AbonnementProprietaire"("proprietaireId", "dateFin");

-- AddForeignKey
ALTER TABLE "AbonnementProprietaire" ADD CONSTRAINT "AbonnementProprietaire_proprietaireId_fkey" FOREIGN KEY ("proprietaireId") REFERENCES "Proprietaire"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AbonnementProprietaire" ADD CONSTRAINT "AbonnementProprietaire_planId_fkey" FOREIGN KEY ("planId") REFERENCES "PlanAbonnement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Règles que Prisma ne sait pas décrire.
ALTER TABLE "PlanAbonnement" ADD CONSTRAINT "PlanAbonnement_valeurs_valides" CHECK ("prix" >= 200 AND "dureeJours" > 0 AND "quotaAnnonces" > 0);
ALTER TABLE "ConfigMonetisation" ADD CONSTRAINT "ConfigMonetisation_quota_valide" CHECK ("quotaAnnoncesGratuites" >= 0);
