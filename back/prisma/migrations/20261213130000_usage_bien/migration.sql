-- L'usage du bien (habitation, espace événementiel, vente) remplace le référentiel « type de transaction ».
-- Chaque usage a son propre parcours ; le code s'appuie sur cette liste fixe plutôt que sur des libellés modifiables.

-- CreateEnum
CREATE TYPE "UsageBien" AS ENUM ('HABITATION', 'EVENEMENTIEL', 'VENTE');

-- AlterTable
ALTER TABLE "Bien" ADD COLUMN "usage" "UsageBien";
ALTER TABLE "Alerte" ADD COLUMN "usage" "UsageBien";
ALTER TABLE "TypeLogement" ADD COLUMN "usages" "UsageBien"[] DEFAULT ARRAY['HABITATION', 'VENTE']::"UsageBien"[];

-- Reprise des données : un espace événementiel ne se loue pas pour y habiter.
UPDATE "TypeLogement" SET "usages" = ARRAY['EVENEMENTIEL']::"UsageBien"[] WHERE "slug" = 'espace-evenementiel';

-- Vente reste vente. Une location d'espace événementiel devient EVENEMENTIEL, sauf si un bail y est encore en cours :
-- ce bien garde alors l'usage HABITATION pour ne pas casser la gestion du bail.
UPDATE "Bien" AS b
SET "usage" = CASE
  WHEN tt."slug" = 'vente' THEN 'VENTE'::"UsageBien"
  WHEN EXISTS (
    SELECT 1 FROM "TypeLogement" tl WHERE tl."id" = b."typeLogementId" AND tl."slug" = 'espace-evenementiel'
  ) AND NOT EXISTS (
    SELECT 1 FROM "BailLocation" bl
    WHERE bl."bienId" = b."id" AND bl."statut" IN ('EN_ATTENTE', 'ACTIF', 'EN_PREAVIS', 'EN_RENOUVELLEMENT')
  ) THEN 'EVENEMENTIEL'::"UsageBien"
  ELSE 'HABITATION'::"UsageBien"
END
FROM "TypeTransaction" AS tt
WHERE tt."id" = b."typeTransactionId";

-- Les alertes enregistraient le libellé du type de transaction.
UPDATE "Alerte"
SET "usage" = CASE lower(trim("typeTransaction"))
  WHEN 'vente' THEN 'VENTE'::"UsageBien"
  WHEN 'location' THEN 'HABITATION'::"UsageBien"
END
WHERE "typeTransaction" IS NOT NULL;

-- DropForeignKey
ALTER TABLE "Bien" DROP CONSTRAINT "Bien_typeTransactionId_fkey";

-- DropIndex
DROP INDEX "Bien_statutAnnonce_typeTransactionId_idx";
DROP INDEX "Bien_typeTransactionId_idx";

-- AlterTable
ALTER TABLE "Bien" DROP COLUMN "typeTransactionId";
ALTER TABLE "Alerte" DROP COLUMN "typeTransaction";

-- DropTable
DROP TABLE "TypeTransaction";

-- CreateIndex
CREATE INDEX "Bien_statutAnnonce_usage_idx" ON "Bien"("statutAnnonce", "usage");
