-- Gestion des charges de la plateforme : catégories gérées par l'admin, charges récurrentes ou ponctuelles,
-- historique des modifications et rappels d'échéance déjà envoyés.

-- CreateEnum
CREATE TYPE "PeriodiciteCharge" AS ENUM ('JOUR', 'SEMAINE', 'MOIS', 'ANNEE', 'PONCTUELLE');
CREATE TYPE "StatutCharge" AS ENUM ('ACTIF', 'SUSPENDU', 'RESILIE');
CREATE TYPE "ActionHistoriqueCharge" AS ENUM ('CREATION', 'MODIFICATION', 'RESILIATION');

-- CreateTable
CREATE TABLE "CategorieCharge" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CategorieCharge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Charge" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "description" TEXT,
    "categorieId" TEXT NOT NULL,
    "fournisseur" TEXT NOT NULL,
    "montant" INTEGER NOT NULL,
    "periodicite" "PeriodiciteCharge" NOT NULL,
    "dateDebut" DATE NOT NULL,
    "prochaineEcheance" DATE,
    "dateFin" DATE,
    "statut" "StatutCharge" NOT NULL DEFAULT 'ACTIF',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Charge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChargeHistorique" (
    "id" TEXT NOT NULL,
    "chargeId" TEXT NOT NULL,
    "action" "ActionHistoriqueCharge" NOT NULL,
    "adminId" TEXT,
    "adminEmail" TEXT,
    "avant" JSONB,
    "apres" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChargeHistorique_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChargeRappel" (
    "id" TEXT NOT NULL,
    "chargeId" TEXT NOT NULL,
    "echeance" DATE NOT NULL,
    "joursAvant" INTEGER NOT NULL,
    "envoyeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChargeRappel_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CategorieCharge_nom_key" ON "CategorieCharge"("nom");
CREATE INDEX "Charge_statut_periodicite_idx" ON "Charge"("statut", "periodicite");
CREATE INDEX "Charge_prochaineEcheance_idx" ON "Charge"("prochaineEcheance");
CREATE INDEX "Charge_categorieId_idx" ON "Charge"("categorieId");
CREATE INDEX "ChargeHistorique_chargeId_createdAt_idx" ON "ChargeHistorique"("chargeId", "createdAt");
CREATE UNIQUE INDEX "ChargeRappel_chargeId_echeance_joursAvant_key" ON "ChargeRappel"("chargeId", "echeance", "joursAvant");

-- AddForeignKey
ALTER TABLE "Charge" ADD CONSTRAINT "Charge_categorieId_fkey" FOREIGN KEY ("categorieId") REFERENCES "CategorieCharge"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ChargeHistorique" ADD CONSTRAINT "ChargeHistorique_chargeId_fkey" FOREIGN KEY ("chargeId") REFERENCES "Charge"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChargeRappel" ADD CONSTRAINT "ChargeRappel_chargeId_fkey" FOREIGN KEY ("chargeId") REFERENCES "Charge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Règles que Prisma ne sait pas décrire : elles vivent uniquement dans cette migration.
ALTER TABLE "Charge" ADD CONSTRAINT "Charge_regles" CHECK (
  "montant" > 0
  -- Une dépense ponctuelle n'a pas d'échéance ; une charge récurrente en a toujours une.
  AND (("periodicite" = 'PONCTUELLE') = ("prochaineEcheance" IS NULL))
  -- Une date de fin existe si et seulement si la charge est résiliée.
  AND (("statut" = 'RESILIE') = ("dateFin" IS NOT NULL))
  AND ("dateFin" IS NULL OR "dateFin" >= "dateDebut")
  AND ("prochaineEcheance" IS NULL OR "prochaineEcheance" >= "dateDebut")
);
ALTER TABLE "ChargeRappel" ADD CONSTRAINT "ChargeRappel_delai_valide" CHECK ("joursAvant" IN (0, 3, 7));
