-- Suppression de la commission sur les loyers et des notifications payantes.
-- Aucune de ces deux fonctions n'était branchée : ces colonnes et types ne portent pas de revenus réels.

-- Garde-fou : la migration s'arrête si des transactions utilisent encore un type supprimé,
-- plutôt que d'effacer des données en silence.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "Transaction"
    WHERE "type"::text IN ('COMMISSION_LOYER', 'PAIEMENT_CANAUX_NOTIFICATION')
  ) THEN
    RAISE EXCEPTION 'Des transactions COMMISSION_LOYER ou PAIEMENT_CANAUX_NOTIFICATION existent : à examiner avant de supprimer ces types.';
  END IF;
END $$;

-- AlterEnum
BEGIN;
CREATE TYPE "TypePaiement_new" AS ENUM ('PAIEMENT_LOYER', 'PAIEMENT_PREMIUM', 'PAIEMENT_PROMOTION', 'REMBOURSEMENT', 'RESTITUTION_CAUTION', 'MISE_EN_AVANT');
ALTER TABLE "Transaction" ALTER COLUMN "type" TYPE "TypePaiement_new" USING ("type"::text::"TypePaiement_new");
ALTER TYPE "TypePaiement" RENAME TO "TypePaiement_old";
ALTER TYPE "TypePaiement_new" RENAME TO "TypePaiement";
DROP TYPE "public"."TypePaiement_old";
COMMIT;

-- AlterTable
ALTER TABLE "ConfigMonetisation" DROP COLUMN "commissionActive",
DROP COLUMN "tauxCommission";

-- AlterTable
ALTER TABLE "EcheancierLoyer" DROP COLUMN "commissionMontant",
DROP COLUMN "commissionTaux",
DROP COLUMN "montantNet";

-- AlterTable
ALTER TABLE "Proprietaire" DROP COLUMN "canauxNotificationPayes";
