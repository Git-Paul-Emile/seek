import * as Sentry from "@sentry/node";

/**
 * Envoie une erreur de test à Sentry pour vérifier la configuration.
 *   npm run sentry:verifier
 * L'erreur doit apparaître dans le projet Sentry « seek-back » sous quelques secondes.
 */

const DELAI_ENVOI_MS = 5_000;

const main = async () => {
  if (!process.env.SENTRY_DSN?.trim()) {
    console.error("SENTRY_DSN est absent de back/.env : rien ne peut être envoyé.");
    process.exitCode = 1;
    return;
  }
  const idEvenement = Sentry.captureException(new Error("Test de configuration Sentry SEEK (à ignorer)"), {
    tags: { evenement: "sentry.verification" },
  });
  const envoye = await Sentry.flush(DELAI_ENVOI_MS);
  if (!envoye) {
    console.error("L'envoi n'a pas abouti dans le délai : vérifiez le DSN et l'accès réseau.");
    process.exitCode = 1;
    return;
  }
  console.log(`Erreur de test envoyée (identifiant ${idEvenement}). Vérifiez son arrivée dans Sentry.`);
};

void main();
