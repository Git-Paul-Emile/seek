-- Espaces événementiels : capacité d'accueil, tarifs et disponibilité tenus par le propriétaire.
-- Seek n'enregistre aucune réservation : le visiteur contacte le propriétaire.

-- CreateEnum
CREATE TYPE "ModeTarifSalle" AS ENUM ('FORFAIT', 'HEURE');
CREATE TYPE "DisponibiliteSalle" AS ENUM ('DISPONIBLE', 'RESERVEE', 'EN_MAINTENANCE');

-- AlterTable
ALTER TABLE "Bien" ADD COLUMN "capaciteAccueil" INTEGER,
ADD COLUMN "disponibiliteSalle" "DisponibiliteSalle";

-- La capacité était un champ dynamique « Capacité » (personnes) : elle devient une colonne du bien.
UPDATE "Bien" AS b
SET "capaciteAccueil" = CAST(trim(v."valeur") AS INTEGER)
FROM "BienChampValeur" AS v
JOIN "Champ" AS c ON c."id" = v."champId"
WHERE v."bienId" = b."id"
  AND c."nom" = 'Capacité'
  AND c."unite" = 'personnes'
  AND trim(v."valeur") ~ '^[0-9]{1,6}$';

DELETE FROM "Champ" WHERE "nom" = 'Capacité' AND "unite" = 'personnes';

-- Les salles existantes : réservées jusqu'à leur date « Disponible le » si elle est à venir, disponibles sinon.
UPDATE "Bien" SET "disponibiliteSalle" = 'RESERVEE' WHERE "usage" = 'EVENEMENTIEL' AND "disponibleLe" > CURRENT_DATE;
UPDATE "Bien" SET "disponibiliteSalle" = 'DISPONIBLE', "disponibleLe" = NULL
WHERE "usage" = 'EVENEMENTIEL' AND "disponibiliteSalle" IS NULL;

-- CreateTable
CREATE TABLE "TarifSalle" (
    "id" TEXT NOT NULL,
    "bienId" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "mode" "ModeTarifSalle" NOT NULL,
    "montant" INTEGER NOT NULL,
    "heureDebut" INTEGER NOT NULL,
    "heureFin" INTEGER NOT NULL,
    "dureeMinHeures" INTEGER,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TarifSalle_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TarifSalle_bienId_idx" ON "TarifSalle"("bienId");

-- AddForeignKey
ALTER TABLE "TarifSalle" ADD CONSTRAINT "TarifSalle_bienId_fkey" FOREIGN KEY ("bienId") REFERENCES "Bien"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Règles que Prisma ne sait pas décrire : elles vivent uniquement dans cette migration.
ALTER TABLE "TarifSalle" ADD CONSTRAINT "TarifSalle_plage_valide" CHECK (
  "montant" > 0 AND "heureDebut" BETWEEN 0 AND 1439 AND "heureFin" BETWEEN 0 AND 1439 AND "heureDebut" <> "heureFin"
);
-- Une salle réservée ou en maintenance a une date de retour ; une salle disponible n'en a pas.
-- Les autres usages (disponibiliteSalle vide) gardent leur date « Disponible le » libre.
ALTER TABLE "Bien" ADD CONSTRAINT "Bien_disponibilite_salle_coherente" CHECK (
  "disponibiliteSalle" IS NULL OR (("disponibleLe" IS NULL) = ("disponibiliteSalle" = 'DISPONIBLE'))
);
