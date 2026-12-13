import "dotenv/config";
import { randomUUID } from "node:crypto";
import { createDiditSession, recupererSessionDidit } from "../src/services/didit.service.js";

/**
 * Vérification de l'intégration Didit avec le code réellement utilisé par l'application.
 *
 *   npm run didit:verifier                       configuration
 *   npm run didit:verifier -- --creer            ouvre une session de vérification de test
 *   npm run didit:verifier -- --session <id>     statut réel d'une session chez Didit
 *
 * Une session de test n'est rattachée à aucun propriétaire : son résultat n'est appliqué à aucun compte.
 * Chaque session créée peut être facturée par Didit selon votre offre.
 */

const afficher = (titre: string, valeur: unknown) => console.log(`\n${titre}\n${JSON.stringify(valeur, null, 2)}`);

const presence = (nom: string): string => (process.env[nom]?.trim() ? "présent" : "ABSENT");

const main = async () => {
  afficher("Configuration (présence seulement, aucune valeur affichée)", {
    DIDIT_API_KEY: presence("DIDIT_API_KEY"),
    DIDIT_WORKFLOW_ID: presence("DIDIT_WORKFLOW_ID"),
    DIDIT_WEBHOOK_SECRET: presence("DIDIT_WEBHOOK_SECRET"),
  });

  const [option, valeur] = process.argv.slice(2);
  if (!option) return;

  if (option === "--creer") {
    const retour = `${process.env.FRONTEND_URL?.trim() || "https://example.com"}/owner/verification?didit=return`;
    const session = await createDiditSession(`test-seek-${randomUUID()}`, retour);
    afficher("Session créée : ouvrez url pour faire la vérification de test", session);
    return;
  }
  if (option === "--session" && valeur) {
    const etat = await recupererSessionDidit(valeur);
    afficher("État de la session chez Didit", etat ?? "Session inconnue de Didit (404)");
    return;
  }
  console.error(`Option inconnue ou valeur manquante : ${option}`);
  process.exitCode = 1;
};

main().catch((error: unknown) => {
  console.error(error instanceof Error ? `${error.name} : ${error.message}` : error);
  process.exitCode = 1;
});
