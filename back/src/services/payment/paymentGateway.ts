import { AppError } from "../../utils/AppError.js";

/**
 * Contrat interne de paiement en ligne.
 * Le code métier ne connaît que ce contrat, jamais le nom ni les champs du fournisseur
 * (voir rules/10-stack/external-services.md).
 */

export type PaymentStatus = "PENDING" | "SUCCESS" | "FAILED" | "NOT_FOUND" | "UNKNOWN";

export type OnlinePaymentKind = "rent" | "premium" | "subscription";

export interface CheckoutRequest {
  /** Montant entier dans la devise (XOF n'a pas de centimes). */
  amount: number;
  currency: string;
  customer: { email: string; name: string; phone?: string | null };
  description: string;
  returnUrl: string;
  internalTransactionId: string;
  kind: OnlinePaymentKind;
  /** Au-delà, la page de paiement n'accepte plus de paiement. */
  expiresAt: Date;
}

export interface CheckoutSession {
  sessionId: string;
  checkoutUrl: string;
}

export interface PaymentVerification {
  status: PaymentStatus;
  currency: string | null;
  /** Montant demandé au payeur, hors frais, en chaîne décimale. */
  requestedAmount: string | null;
  /** Ce que le payeur a déboursé, en chaîne décimale. */
  chargedAmount: string | null;
  /** Ce qui revient à SEEK, en chaîne décimale. */
  netAmount: string | null;
}

export type CheckoutSessionState = "PENDING" | "PAID" | "EXPIRED" | "CANCELLED" | "UNKNOWN";

export interface CheckoutSessionStatus {
  state: CheckoutSessionState;
  /** Identifiant du paiement associé, connu dès qu'une tentative de paiement existe. */
  paymentId: string | null;
}

/** CLOSED : la session ne peut plus être payée. REFUSED : le fournisseur refuse de la fermer (paiement possiblement en cours). */
export type CheckoutCancellation = "CLOSED" | "REFUSED";

export type PaymentEventType = "PAYMENT_SUCCEEDED" | "PAYMENT_FAILED" | "IGNORED";

export interface PaymentEvent {
  type: PaymentEventType;
  /** Identifiant du paiement chez le fournisseur. Il ne désigne pas la session de checkout. */
  paymentId: string | null;
}

export interface PaymentGateway {
  readonly providerName: string;
  isConfigured(): boolean;
  createCheckoutSession(request: CheckoutRequest): Promise<CheckoutSession>;
  cancelCheckoutSession(sessionId: string): Promise<CheckoutCancellation>;
  getCheckoutSessionStatus(sessionId: string): Promise<CheckoutSessionStatus>;
  verifyPayment(paymentId: string): Promise<PaymentVerification>;
  /** Retourne null si la signature ou la fraîcheur du webhook est invalide. */
  parseWebhook(rawBody: Buffer, getHeader: (name: string) => string | undefined): PaymentEvent | null;
}

/**
 * NOT_CREATED : le fournisseur a répondu et n'a rien créé.
 * UNCERTAIN : pas de réponse exploitable, le fournisseur a peut-être créé la ressource.
 */
export type ProviderFailureOutcome = "NOT_CREATED" | "UNCERTAIN";

/** Détail technique du refus, pour les logs et le diagnostic. Jamais renvoyé au client. */
export interface ProviderFailureDetail {
  httpStatus: number | null;
  code: string | null;
  /** Erreurs de validation par champ renvoyées par le fournisseur (réponse 400). */
  fields?: Record<string, string[]>;
}

export class PaymentProviderError extends AppError {
  constructor(
    message: string,
    statusCode: number,
    public readonly outcome: ProviderFailureOutcome,
    public readonly detail: ProviderFailureDetail = { httpStatus: null, code: null },
  ) {
    super(message, statusCode);
    // AppError fixe son propre prototype : on rétablit celui de la sous-classe pour instanceof.
    Object.setPrototypeOf(this, PaymentProviderError.prototype);
    this.name = "PaymentProviderError";
  }
}
