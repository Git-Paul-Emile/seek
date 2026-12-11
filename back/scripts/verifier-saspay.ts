import "dotenv/config";
import { randomUUID } from "node:crypto";
import { sasPayGateway } from "../src/services/payment/sasPayGateway.js";
import { PaymentProviderError } from "../src/services/payment/paymentGateway.js";

/**
 * Vérification de l'intégration SasPay en sandbox, avec l'adapter réellement utilisé par l'application.
 *
 *   npm run saspay:verifier                          configuration
 *   npm run saspay:verifier -- --creer <email>       ouvre une session de test de 200 XOF
 *   npm run saspay:verifier -- --session <id>        statut d'une session et paiement associé
 *   npm run saspay:verifier -- --paiement <id>       vérification d'un paiement (montants lus)
 *
 * Refuse de s'exécuter avec une clé de production.
 */

// Minimum accepté par SasPay pour un encaissement en XOF.
const MONTANT_TEST = 200;
const VALIDITE_SESSION_MS = 30 * 60 * 1000;

const afficher = (titre: string, valeur: unknown) => console.log(`\n${titre}\n${JSON.stringify(valeur, null, 2)}`);

const verifierConfiguration = (): boolean => {
  const cle = process.env.SASPAY_API_KEY?.trim() ?? "";
  if (cle.startsWith("sk_live_")) {
    console.error("Clé de production détectée : ce script ne s'exécute qu'avec une clé sk_test_.");
    return false;
  }
  afficher("Configuration (présence seulement, aucune valeur affichée)", {
    SASPAY_API_KEY: cle.startsWith("sk_test_") ? "clé de test présente" : "absente ou format inattendu",
    SASPAY_WEBHOOK_SECRET: process.env.SASPAY_WEBHOOK_SECRET?.trim() ? "présent" : "absent",
    SASPAY_FEE_CHARGE_MODE: process.env.SASPAY_FEE_CHARGE_MODE?.trim() || "non défini (configuration du compte marchand)",
    configurationValide: sasPayGateway.isConfigured(),
  });
  return cle.startsWith("sk_test_");
};

const main = async () => {
  if (!verifierConfiguration()) {
    process.exitCode = 1;
    return;
  }
  const [option, valeur] = process.argv.slice(2);
  if (!option) return;
  if (!valeur) {
    console.error(`Valeur manquante après ${option}.`);
    process.exitCode = 1;
    return;
  }

  if (option === "--creer") {
    afficher("Paramètres envoyés (hors clé)", {
      returnUrl: process.env.FRONTEND_URL?.trim() || "https://example.com",
      pays: process.env.SASPAY_COUNTRY?.trim() || "SN",
      devise: process.env.SASPAY_CURRENCY?.trim() || "XOF",
    });
    const session = await sasPayGateway.createCheckoutSession({
      amount: MONTANT_TEST,
      currency: process.env.SASPAY_CURRENCY?.trim() || "XOF",
      customer: { email: valeur, name: "Test SEEK" },
      description: "Test d'intégration SEEK",
      returnUrl: process.env.FRONTEND_URL?.trim() || "https://example.com",
      internalTransactionId: `test-${randomUUID()}`,
      kind: "rent",
      expiresAt: new Date(Date.now() + VALIDITE_SESSION_MS),
    });
    afficher("Session créée : ouvrez checkoutUrl et payez avec un numéro de test", session);
  } else if (option === "--session") {
    afficher("Statut de la session", await sasPayGateway.getCheckoutSessionStatus(valeur));
  } else if (option === "--paiement") {
    afficher("Vérification du paiement", await sasPayGateway.verifyPayment(valeur));
  } else {
    console.error(`Option inconnue : ${option}`);
    process.exitCode = 1;
  }
};

main().catch((error: unknown) => {
  console.error(error instanceof Error ? `${error.name} : ${error.message}` : error);
  if (error instanceof PaymentProviderError) {
    afficher("Réponse de SasPay", { codeHttp: error.detail.httpStatus, codeErreur: error.detail.code, champsRefuses: error.detail.fields ?? null });
  }
  process.exitCode = 1;
});
