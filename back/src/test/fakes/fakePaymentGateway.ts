import {
  PaymentProviderError,
  type CheckoutCancellation,
  type CheckoutRequest,
  type CheckoutSession,
  type CheckoutSessionStatus,
  type PaymentEvent,
  type PaymentGateway,
  type PaymentVerification,
} from "../../services/payment/paymentGateway.js";

/** Fournisseur de paiement en mémoire : aucune clé, aucun réseau. */
export class FakePaymentGateway implements PaymentGateway {
  readonly providerName = "FakePay";
  configured = true;
  nextSession: CheckoutSession | PaymentProviderError = { sessionId: "session-1", checkoutUrl: "https://pay.test/session-1" };
  readonly verifications = new Map<string, PaymentVerification>();
  readonly cancellations = new Map<string, CheckoutCancellation>();
  readonly sessionStatuses = new Map<string, CheckoutSessionStatus>();
  readonly createdRequests: CheckoutRequest[] = [];
  readonly cancelledSessions: string[] = [];

  isConfigured(): boolean {
    return this.configured;
  }

  async createCheckoutSession(request: CheckoutRequest): Promise<CheckoutSession> {
    this.createdRequests.push(request);
    if (this.nextSession instanceof PaymentProviderError) throw this.nextSession;
    return this.nextSession;
  }

  async cancelCheckoutSession(sessionId: string): Promise<CheckoutCancellation> {
    this.cancelledSessions.push(sessionId);
    return this.cancellations.get(sessionId) ?? "CLOSED";
  }

  async getCheckoutSessionStatus(sessionId: string): Promise<CheckoutSessionStatus> {
    return this.sessionStatuses.get(sessionId) ?? { state: "PENDING", paymentId: null };
  }

  async verifyPayment(paymentId: string): Promise<PaymentVerification> {
    return this.verifications.get(paymentId) ?? { status: "NOT_FOUND", currency: null, requestedAmount: null, chargedAmount: null, netAmount: null };
  }

  parseWebhook(): PaymentEvent | null {
    return null;
  }

  paiementReussi(paymentId: string, montant: string, overrides: Partial<PaymentVerification> = {}): void {
    this.verifications.set(paymentId, {
      status: "SUCCESS",
      currency: "XOF",
      requestedAmount: montant,
      chargedAmount: montant,
      netAmount: montant,
      ...overrides,
    });
  }
}
