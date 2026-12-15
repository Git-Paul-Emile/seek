/**
 * Contrat interne d'envoi d'argent (payout) vers un compte Mobile Money.
 * Le code métier ne connaît que ce contrat, jamais le nom ni les champs du fournisseur
 * (voir rules/10-stack/external-services.md).
 */

export type PayoutStatus = "PENDING" | "SUCCESS" | "FAILED" | "NOT_FOUND" | "UNKNOWN";

export interface PayoutNetwork {
  /** Code du réseau chez le fournisseur, à transmettre tel quel pour l'envoi. */
  code: string;
  name: string;
}

export interface PayoutRequest {
  /** Montant entier dans la devise, reçu en totalité par le bénéficiaire : les frais sont à la charge de l'émetteur. */
  amount: number;
  currency: string;
  /** Pays ISO2 du numéro. */
  country: string;
  network: string;
  /** Numéro national, sans indicatif. */
  msisdn: string;
  recipient: { name: string; phone: string | null; email: string | null };
  description: string;
  /** Même clé, même envoi : une nouvelle tentative avec la même clé ne crée jamais un second versement. */
  idempotencyKey: string;
  internalId: string;
}

export interface PayoutVerification {
  status: PayoutStatus;
  currency: string | null;
  /** Montants en chaînes décimales. */
  requestedAmount: string | null;
  /** Débité du solde de l'émetteur, frais compris. */
  debitedAmount: string | null;
  /** Reçu par le bénéficiaire. */
  netAmount: string | null;
  feeChargeMode: string | null;
}

export interface PayoutGateway {
  readonly providerName: string;
  isConfigured(): boolean;
  /** Réseaux Mobile Money actifs d'un pays (ISO2). */
  listNetworks(country: string): Promise<PayoutNetwork[]>;
  /** Lève PaymentProviderError : NOT_CREATED si rien n'a été envoyé, UNCERTAIN si l'envoi a pu avoir lieu. */
  initiatePayout(request: PayoutRequest): Promise<{ payoutId: string }>;
  verifyPayout(payoutId: string): Promise<PayoutVerification>;
}
