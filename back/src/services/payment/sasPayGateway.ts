import { createHmac, timingSafeEqual } from "node:crypto";
import { StatusCodes } from "http-status-codes";
import { AppError } from "../../utils/AppError.js";
import {
  PaymentProviderError,
  type CheckoutCancellation,
  type CheckoutRequest,
  type CheckoutSession,
  type CheckoutSessionState,
  type CheckoutSessionStatus,
  type PaymentEvent,
  type PaymentGateway,
  type PaymentStatus,
  type PaymentVerification,
} from "./paymentGateway.js";

/**
 * Adapter SasPay. Seul fichier du projet qui connaît l'API SasPay.
 * Référence : spécification OpenAPI https://docs.saspay.me/api-reference/openapi.json
 * et page webhooks https://docs.saspay.me/api-reference/webhooks.
 */

const API_BASE_URL = "https://api.saspay.me/api/v1";
const TIMEOUT_MS = 15_000;
const WEBHOOK_MAX_AGE_SECONDS = 300;
const DEFAULT_COUNTRY = "SN";
const DEFAULT_CURRENCY = "XOF";

/** SasPay ignore ce champ sans erreur si l'option ALLOW_CLIENT_OVERRIDE n'est pas activée sur le compte marchand. */
const SASPAY_FEE_MODES = new Set(["ADD_ON", "DEDUCTED"]);
const SUCCESS_EVENTS = new Set(["transaction.success"]);
const FAILURE_EVENTS = new Set(["transaction.failed", "transaction.cancelled"]);
const KNOWN_PAYMENT_STATUSES = new Set<PaymentStatus>(["PENDING", "SUCCESS", "FAILED"]);
const KNOWN_SESSION_STATES = new Set<CheckoutSessionState>(["PENDING", "PAID", "EXPIRED", "CANCELLED"]);

type JsonRecord = Record<string, unknown>;

interface SasPayResponse {
  httpStatus: number;
  data: JsonRecord | null;
}

const readEnv = (name: string): string | null => process.env[name]?.trim() || null;

const asRecord = (value: unknown): JsonRecord | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as JsonRecord) : null;

const asString = (value: unknown): string | null =>
  typeof value === "string" && value.length > 0 ? value : null;

const requireApiKey = (): string => {
  const apiKey = readEnv("SASPAY_API_KEY");
  if (!apiKey) {
    throw new AppError("Le paiement en ligne n'est pas configuré.", StatusCodes.SERVICE_UNAVAILABLE);
  }
  return apiKey;
};

/** Mode de frais demandé, ou null pour laisser la configuration du marchand s'appliquer. */
const configuredFeeMode = (): string | null => readEnv("SASPAY_FEE_CHARGE_MODE");

const amountAsDecimal = (amount: number): string => {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new AppError("Le montant du paiement est invalide.", StatusCodes.BAD_REQUEST);
  }
  return amount.toFixed(2);
};

/** Envoie la requête. Une absence de réponse lève une erreur UNCERTAIN : le fournisseur a peut-être agi. */
const callSasPay = async (path: string, init: RequestInit): Promise<SasPayResponse> => {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${requireApiKey()}`, "Content-Type": "application/json", ...init.headers },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new PaymentProviderError(
      "SASPay est temporairement indisponible. Réessayez dans quelques instants.",
      StatusCodes.BAD_GATEWAY,
      "UNCERTAIN",
    );
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  const envelope = asRecord(payload);
  const data = envelope?.success === true ? asRecord(envelope.data) : null;
  return { httpStatus: response.status, data };
};

/** Traduit un refus explicite de SasPay en erreur interne. Le fournisseur n'a rien fait. */
const rejectedByProvider = (httpStatus: number): PaymentProviderError => {
  if (httpStatus === StatusCodes.UNAUTHORIZED || httpStatus === StatusCodes.FORBIDDEN) {
    return new PaymentProviderError("La configuration du paiement SASPay doit être vérifiée.", StatusCodes.SERVICE_UNAVAILABLE, "NOT_CREATED");
  }
  if (httpStatus === StatusCodes.UNPROCESSABLE_ENTITY) {
    return new PaymentProviderError("SASPay ne peut pas traiter ce paiement avec la configuration actuelle.", StatusCodes.UNPROCESSABLE_ENTITY, "NOT_CREATED");
  }
  if (httpStatus === StatusCodes.TOO_MANY_REQUESTS) {
    return new PaymentProviderError("Trop de demandes de paiement. Réessayez dans quelques instants.", StatusCodes.TOO_MANY_REQUESTS, "NOT_CREATED");
  }
  return new PaymentProviderError("SASPay n'a pas pu traiter la demande de paiement.", StatusCodes.BAD_GATEWAY, "NOT_CREATED");
};

const uncertainProviderFailure = (): PaymentProviderError =>
  new PaymentProviderError("SASPay n'a pas pu traiter la demande de paiement.", StatusCodes.BAD_GATEWAY, "UNCERTAIN");

/** 4xx hors 409 : SasPay a lu la requête et l'a refusée. 409 et 5xx : état inconnu. */
const isExplicitRejection = (httpStatus: number): boolean =>
  httpStatus >= 400 && httpStatus < 500 && httpStatus !== StatusCodes.CONFLICT;

const isSuccess = (httpStatus: number): boolean => httpStatus >= 200 && httpStatus < 300;

const isValidSignature = (rawBody: Buffer, signature: string | undefined, timestamp: string | undefined, secret: string): boolean => {
  if (!signature || !/^[a-f\d]{64}$/i.test(signature) || !timestamp || !/^\d+$/.test(timestamp)) return false;
  const timestampSeconds = Number(timestamp);
  if (!Number.isSafeInteger(timestampSeconds) || Math.abs(Date.now() / 1000 - timestampSeconds) > WEBHOOK_MAX_AGE_SECONDS) return false;

  const expected = createHmac("sha256", secret).update(`${timestamp}.`).update(rawBody).digest();
  const supplied = Buffer.from(signature, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
};

const getCheckoutSessionStatus = async (sessionId: string): Promise<CheckoutSessionStatus> => {
  const { httpStatus, data } = await callSasPay(`/checkout-sessions/${encodeURIComponent(sessionId)}/status/`, { method: "GET" });
  if (httpStatus === StatusCodes.NOT_FOUND) return { state: "UNKNOWN", paymentId: null };
  if (isExplicitRejection(httpStatus)) throw rejectedByProvider(httpStatus);
  if (!isSuccess(httpStatus) || !data) throw uncertainProviderFailure();

  const state = asString(data.status) as CheckoutSessionState | null;
  return {
    state: state && KNOWN_SESSION_STATES.has(state) ? state : "UNKNOWN",
    paymentId: asString(data.transaction_id),
  };
};

export const sasPayGateway: PaymentGateway = {
  providerName: "SASPay",

  isConfigured(): boolean {
    const feeMode = configuredFeeMode();
    return Boolean(readEnv("SASPAY_API_KEY") && readEnv("SASPAY_WEBHOOK_SECRET") && (!feeMode || SASPAY_FEE_MODES.has(feeMode)));
  },

  async createCheckoutSession(request: CheckoutRequest): Promise<CheckoutSession> {
    const feeMode = configuredFeeMode();
    if (feeMode && !SASPAY_FEE_MODES.has(feeMode)) {
      throw new AppError("La configuration des frais SASPay est invalide.", StatusCodes.SERVICE_UNAVAILABLE);
    }
    const body = JSON.stringify({
      amount: amountAsDecimal(request.amount),
      currency: request.currency || readEnv("SASPAY_CURRENCY") || DEFAULT_CURRENCY,
      country: readEnv("SASPAY_COUNTRY") ?? DEFAULT_COUNTRY,
      description: request.description,
      customer_email: request.customer.email,
      customer_name: request.customer.name,
      ...(request.customer.phone ? { customer_phone: request.customer.phone } : {}),
      return_url: request.returnUrl,
      ...(feeMode ? { fee_charge_mode: feeMode } : {}),
      expires_at: request.expiresAt.toISOString(),
      metadata: { seek_transaction_id: request.internalTransactionId, seek_payment_type: request.kind },
    });

    const { httpStatus, data } = await callSasPay("/checkout-sessions/", { method: "POST", body });
    if (isExplicitRejection(httpStatus)) throw rejectedByProvider(httpStatus);

    const sessionId = asString(data?.id);
    const checkoutUrl = asString(data?.checkout_url);
    if (!isSuccess(httpStatus) || !sessionId || !checkoutUrl) throw uncertainProviderFailure();
    return { sessionId, checkoutUrl };
  },

  async cancelCheckoutSession(sessionId: string): Promise<CheckoutCancellation> {
    const { httpStatus } = await callSasPay(`/checkout-sessions/${encodeURIComponent(sessionId)}/cancel/`, { method: "POST", body: "{}" });
    if (isSuccess(httpStatus) || httpStatus === StatusCodes.NOT_FOUND) return "CLOSED";
    if (httpStatus === StatusCodes.CONFLICT) {
      // 409 : la session n'est plus PENDING. Elle est fermée, sauf si elle a été payée.
      const { state } = await getCheckoutSessionStatus(sessionId);
      return state === "PAID" || state === "PENDING" || state === "UNKNOWN" ? "REFUSED" : "CLOSED";
    }
    if (isExplicitRejection(httpStatus)) throw rejectedByProvider(httpStatus);
    throw uncertainProviderFailure();
  },

  getCheckoutSessionStatus,

  async verifyPayment(paymentId: string): Promise<PaymentVerification> {
    const { httpStatus, data } = await callSasPay(`/payments/${encodeURIComponent(paymentId)}/verify/`, { method: "GET" });
    if (httpStatus === StatusCodes.NOT_FOUND) {
      return { status: "NOT_FOUND", currency: null, requestedAmount: null, chargedAmount: null, netAmount: null };
    }
    if (isExplicitRejection(httpStatus)) throw rejectedByProvider(httpStatus);
    if (!isSuccess(httpStatus) || !data) throw uncertainProviderFailure();

    const status = asString(data.status) as PaymentStatus | null;
    return {
      status: status && KNOWN_PAYMENT_STATUSES.has(status) ? status : "UNKNOWN",
      currency: asString(data.currency),
      requestedAmount: asString(data.requested_amount),
      chargedAmount: asString(data.debited_amount),
      netAmount: asString(data.net_amount),
    };
  },

  parseWebhook(rawBody: Buffer, getHeader: (name: string) => string | undefined): PaymentEvent | null {
    const secret = readEnv("SASPAY_WEBHOOK_SECRET");
    if (!secret) return null;
    if (!isValidSignature(rawBody, getHeader("X-Webhook-Signature"), getHeader("X-Webhook-Timestamp"), secret)) return null;

    let root: JsonRecord | null;
    try {
      root = asRecord(JSON.parse(rawBody.toString("utf8")));
    } catch {
      return null;
    }
    const eventName = asString(root?.event);
    const data = asRecord(root?.data);
    if (!eventName || !data) return { type: "IGNORED", paymentId: null };

    return {
      type: SUCCESS_EVENTS.has(eventName) ? "PAYMENT_SUCCEEDED" : FAILURE_EVENTS.has(eventName) ? "PAYMENT_FAILED" : "IGNORED",
      // data.id est l'identifiant de la transaction SasPay, celui qu'attend GET /payments/{payment_id}/verify/.
      paymentId: asString(data.id),
    };
  },
};
