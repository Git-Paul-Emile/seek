BEGIN;

-- Remove notifications and internal requests dedicated to the feature.
DELETE FROM "Notification"
WHERE "type"::text IN (
  'ETAT_DES_LIEUX_DISPONIBLE',
  'ETAT_DES_LIEUX_VALIDE',
  'ETAT_DES_LIEUX_MODIFIE'
);

DELETE FROM "MessageInterne"
WHERE "type" = 'DEMANDE_EDL';

DROP TABLE "ElementEtatDesLieux";
DROP TABLE "PieceEtatDesLieux";
DROP TABLE "EtatDesLieux";

DROP TYPE "TypeEtatDesLieux";
DROP TYPE "StatutEtatDesLieux";
DROP TYPE "StatutContestationElement";
DROP TYPE "EtatElement";

ALTER TYPE "TypeNotification" RENAME TO "TypeNotification_old";

CREATE TYPE "TypeNotification" AS ENUM (
  'RAPPEL_LOYER',
  'CONFIRMATION_PAIEMENT',
  'ALERTE_RETARD',
  'INITIATION_PAIEMENT',
  'VERIFICATION_LOCATAIRE',
  'PAIEMENT_LOCATAIRE',
  'PREAVIS',
  'RESILIATION',
  'FIN_BAIL',
  'CONTRAT',
  'RESET_PASSWORD',
  'ALERTE',
  'VERIFICATION_TELEPHONE',
  'PAIEMENT_ESPECES_LOCATAIRE',
  'CONFIRMATION_ESPECES_PROPRIETAIRE',
  'ANNONCE_VALIDEE',
  'ANNONCE_REJETEE',
  'ANNONCE_MODIFIEE'
);

ALTER TABLE "Notification"
  ALTER COLUMN "type" TYPE "TypeNotification"
  USING "type"::text::"TypeNotification";

DROP TYPE "TypeNotification_old";

COMMIT;
