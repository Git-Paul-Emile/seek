import * as Sentry from "@sentry/node";

/**
 * Signale une erreur que le code intercepte sans la relancer (webhook, tâche planifiée, file).
 * Les erreurs non interceptées des routes partent déjà via Sentry.setupExpressErrorHandler.
 * contexte : identifiants techniques uniquement, jamais de donnée personnelle ni de secret.
 */
export const signalerErreur = (error: unknown, evenement: string, contexte: Record<string, string | number | null> = {}): void => {
  console.error(JSON.stringify({ evenement, ...contexte, erreur: error instanceof Error ? error.message : String(error) }));
  Sentry.captureException(error, { tags: { evenement }, extra: contexte });
};

/** Signale une situation qui demande une action humaine sans être une panne (anomalie de paiement). */
export const signalerAlerte = (message: string, evenement: string, contexte: Record<string, string | number | null> = {}): void => {
  console.warn(JSON.stringify({ evenement, message, ...contexte }));
  Sentry.captureMessage(message, { level: "warning", tags: { evenement }, extra: contexte });
};
