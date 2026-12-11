import "dotenv/config";
import * as Sentry from "@sentry/node";

/**
 * Suivi des erreurs (Sentry). Chargé avant tout autre module par `node --import`.
 * Sans SENTRY_DSN, rien n'est envoyé (développement, tests).
 *
 * SEEK traite des mots de passe, des paiements et des vérifications d'identité :
 * les données que le SDK collecte par défaut sont coupées. Seuls l'erreur, sa pile d'appels
 * et le contexte ajouté explicitement par le code (identifiants techniques) partent chez Sentry.
 */
const dsn = process.env.SENTRY_DSN?.trim();

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: process.env.SENTRY_ENVIRONMENT?.trim() || process.env.NODE_ENV || "development",
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    databaseQueryData: false,
    queues: false,
    stackFrameVariables: false,
  },
});
