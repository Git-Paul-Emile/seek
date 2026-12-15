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
import type { PayoutGateway, PayoutNetwork, PayoutRequest, PayoutStatus, PayoutVerification } from "./payoutGateway.js";

/**
 * Adapter SasPay. Seul fichier du projet qui connaît l'API SasPay.
 * Référence : spécification OpenAPI https://docs.saspay.me/api-reference/openapi.json
 * et page webhooks https://docs.saspay.me/api-reference/webhooks.
 */

/** Chaque environnement a sa propre URL et ses propres clés (https://docs.saspay.me/api-reference/introduction). */
const LIVE_API_BASE_URL = "https://api.saspay.me/api/v1";
const SANDBOX_API_BASE_URL = "https://sandbox-api.saspay.me/api/v1";
const LIVE_KEY_PREFIX = "sk_live_";
const SANDBOX_KEY_PREFIX = "sk_test_";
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
  /** Code d'erreur SasPay (ex. api_key_scope_forbidden), lu dans error.code ou code. */
  errorCode: string | null;
  /** Erreurs de validation au format SasPay {"champ": ["message"]}. */
  fieldErrors: Record<string, string[]>;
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

/** L'URL suit la clé : une clé de test n'est valable que sur la sandbox, une clé live qu'en production. */
const apiBaseUrlFor = (apiKey: string): string => {
  if (apiKey.startsWith(SANDBOX_KEY_PREFIX)) return SANDBOX_API_BASE_URL;
  if (apiKey.startsWith(LIVE_KEY_PREFIX)) return LIVE_API_BASE_URL;
  throw new AppError("La clé SASPay doit commencer par sk_test_ ou sk_live_.", StatusCodes.SERVICE_UNAVAILABLE);
};

/** Mode de frais demandé, ou null pour laisser la configuration du marchand s'appliquer. */
const configuredFeeMode = (): string | null => readEnv("SASPAY_FEE_CHARGE_MODE");

const amountAsDecimal = (amount: number): string => {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new AppError("Le montant du paiement est invalide.", StatusCodes.BAD_REQUEST);
  }
  return amount.toFixed(2);
};

/** Format documenté : {"champ": ["message"]} à la racine. On lit aussi error et errors par prudence. */
const readFieldErrors = (envelope: JsonRecord | null): Record<string, string[]> => {
  const fieldErrors: Record<string, string[]> = {};
  const sources = [envelope, asRecord(envelope?.error), asRecord(envelope?.errors)];
  for (const source of sources) {
    for (const [field, value] of Object.entries(source ?? {})) {
      if (Array.isArray(value) && value.every((message) => typeof message === "string")) fieldErrors[field] = value as string[];
    }
  }
  return fieldErrors;
};

/** Envoie la requête. Une absence de réponse lève une erreur UNCERTAIN : le fournisseur a peut-être agi. */
const callSasPay = async (path: string, init: RequestInit): Promise<SasPayResponse> => {
  const apiKey = requireApiKey();
  const baseUrl = apiBaseUrlFor(apiKey);
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", ...init.headers },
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
  const errorCode = asString(asRecord(envelope?.error)?.code) ?? asString(envelope?.code);
  return { httpStatus: response.status, data, errorCode, fieldErrors: readFieldErrors(envelope) };
};

/** Traduit un refus explicite de SasPay en erreur interne. Le fournisseur n'a rien fait. */
const rejectedByProvider = ({ httpStatus, errorCode, fieldErrors }: SasPayResponse): PaymentProviderError => {
  const detail = { httpStatus, code: errorCode, ...(Object.keys(fieldErrors).length > 0 ? { fields: fieldErrors } : {}) };
  if (httpStatus === StatusCodes.UNAUTHORIZED || httpStatus === StatusCodes.FORBIDDEN) {
    return new PaymentProviderError("La configuration du paiement SASPay doit être vérifiée.", StatusCodes.SERVICE_UNAVAILABLE, "NOT_CREATED", detail);
  }
  if (httpStatus === StatusCodes.UNPROCESSABLE_ENTITY) {
    return new PaymentProviderError("SASPay ne peut pas traiter ce paiement avec la configuration actuelle.", StatusCodes.UNPROCESSABLE_ENTITY, "NOT_CREATED", detail);
  }
  if (httpStatus === StatusCodes.TOO_MANY_REQUESTS) {
    return new PaymentProviderError("Trop de demandes de paiement. Réessayez dans quelques instants.", StatusCodes.TOO_MANY_REQUESTS, "NOT_CREATED", detail);
  }
  return new PaymentProviderError("SASPay n'a pas pu traiter la demande de paiement.", StatusCodes.BAD_GATEWAY, "NOT_CREATED", detail);
};

const uncertainProviderFailure = (response?: SasPayResponse): PaymentProviderError =>
  new PaymentProviderError("SASPay n'a pas pu traiter la demande de paiement.", StatusCodes.BAD_GATEWAY, "UNCERTAIN", {
    httpStatus: response?.httpStatus ?? null,
    code: response?.errorCode ?? null,
  });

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
  const response = await callSasPay(`/checkout-sessions/${encodeURIComponent(sessionId)}/status/`, { method: "GET" });
  const { httpStatus, data } = response;
  if (httpStatus === StatusCodes.NOT_FOUND) return { state: "UNKNOWN", paymentId: null };
  if (isExplicitRejection(httpStatus)) throw rejectedByProvider(response);
  if (!isSuccess(httpStatus) || !data) throw uncertainProviderFailure(response);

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

    const response = await callSasPay("/checkout-sessions/", { method: "POST", body });
    const { httpStatus, data } = response;
    if (isExplicitRejection(httpStatus)) throw rejectedByProvider(response);

    const sessionId = asString(data?.id);
    const checkoutUrl = asString(data?.checkout_url);
    if (!isSuccess(httpStatus) || !sessionId || !checkoutUrl) throw uncertainProviderFailure(response);
    return { sessionId, checkoutUrl };
  },

  async cancelCheckoutSession(sessionId: string): Promise<CheckoutCancellation> {
    const response = await callSasPay(`/checkout-sessions/${encodeURIComponent(sessionId)}/cancel/`, { method: "POST", body: "{}" });
    const { httpStatus } = response;
    if (isSuccess(httpStatus) || httpStatus === StatusCodes.NOT_FOUND) return "CLOSED";
    if (httpStatus === StatusCodes.CONFLICT) {
      // 409 : la session n'est plus PENDING. Elle est fermée, sauf si elle a été payée.
      const { state } = await getCheckoutSessionStatus(sessionId);
      return state === "PAID" || state === "PENDING" || state === "UNKNOWN" ? "REFUSED" : "CLOSED";
    }
    if (isExplicitRejection(httpStatus)) throw rejectedByProvider(response);
    throw uncertainProviderFailure(response);
  },

  getCheckoutSessionStatus,

  async verifyPayment(paymentId: string): Promise<PaymentVerification> {
    const response = await callSasPay(`/payments/${encodeURIComponent(paymentId)}/verify/`, { method: "GET" });
    const { httpStatus, data } = response;
    if (httpStatus === StatusCodes.NOT_FOUND) {
      return { status: "NOT_FOUND", currency: null, requestedAmount: null, chargedAmount: null, netAmount: null };
    }
    if (isExplicitRejection(httpStatus)) throw rejectedByProvider(response);
    if (!isSuccess(httpStatus) || !data) throw uncertainProviderFailure(response);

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

// ─── Payouts : envoi depuis le solde marchand vers un numéro Mobile Money ─────
// Exigences du compte : scope PAYOUT ou BOTH sur la clé, IP du serveur autorisée, payouts activés.

/** Frais ajoutés au montant débité du solde marchand : le bénéficiaire reçoit le montant demandé. */
const PAYOUT_FEE_MODE = "ADD_ON";
const KNOWN_PAYOUT_STATUSES = new Set<PayoutStatus>(["PENDING", "SUCCESS", "FAILED"]);
const NETWORKS_PAGE_SIZE = 100;

/** Les listes arrivent soit en tableau brut, soit dans data, soit paginées dans results. */
const readList = (payload: unknown): JsonRecord[] => {
  const asList = (value: unknown) => (Array.isArray(value) ? value.map(asRecord).filter((v): v is JsonRecord => v !== null) : null);
  const envelope = asRecord(payload);
  return asList(payload) ?? asList(envelope?.data) ?? asList(asRecord(envelope?.data)?.results) ?? asList(envelope?.results) ?? [];
};

/** Appel GET qui renvoie le corps brut, pour les listes non enveloppées. */
const getRaw = async (path: string): Promise<{ httpStatus: number; payload: unknown }> => {
  const apiKey = requireApiKey();
  try {
    const response = await fetch(`${apiBaseUrlFor(apiKey)}${path}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    return { httpStatus: response.status, payload };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new PaymentProviderError("SASPay est temporairement indisponible.", StatusCodes.BAD_GATEWAY, "UNCERTAIN");
  }
};

export const sasPayPayoutGateway: PayoutGateway = {
  providerName: "SASPay",

  isConfigured(): boolean {
    return Boolean(readEnv("SASPAY_API_KEY"));
  },

  async listNetworks(country: string): Promise<PayoutNetwork[]> {
    const pays = await getRaw("/countries/");
    if (!isSuccess(pays.httpStatus)) throw new PaymentProviderError("SASPay n'a pas pu fournir les pays.", StatusCodes.BAD_GATEWAY, "NOT_CREATED");
    const paysId = readList(pays.payload).find((p) => asString(p.iso_code)?.toUpperCase() === country.toUpperCase())?.id;
    if (typeof paysId !== "string") return [];

    const reseaux = await getRaw(`/networks/?page_size=${NETWORKS_PAGE_SIZE}`);
    if (!isSuccess(reseaux.httpStatus)) throw new PaymentProviderError("SASPay n'a pas pu fournir les réseaux.", StatusCodes.BAD_GATEWAY, "NOT_CREATED");
    return readList(reseaux.payload)
      .filter((r) => r.country === paysId && r.is_active !== false)
      .map((r) => ({ code: asString(r.code), name: asString(r.name) }))
      .filter((r): r is PayoutNetwork => r.code !== null && r.name !== null);
  },

  async initiatePayout(request: PayoutRequest): Promise<{ payoutId: string }> {
    const [firstName, ...lastName] = request.recipient.name.trim().split(/\s+/);
    const body = JSON.stringify({
      amount: amountAsDecimal(request.amount),
      currency: request.currency,
      country: request.country,
      method: request.network,
      recipient: { msisdn: request.msisdn },
      customer: {
        ...(firstName ? { first_name: firstName } : {}),
        ...(lastName.length > 0 ? { last_name: lastName.join(" ") } : {}),
        ...(request.recipient.phone ? { phone: request.recipient.phone } : {}),
        ...(request.recipient.email ? { email: request.recipient.email } : {}),
      },
      description: request.description,
      fee_charge_mode: PAYOUT_FEE_MODE,
      metadata: { seek_versement_id: request.internalId },
    });
    const response = await callSasPay("/payouts/initialize/", {
      method: "POST",
      body,
      headers: { "Idempotency-Key": request.idempotencyKey },
    });
    const { httpStatus, data } = response;
    if (isExplicitRejection(httpStatus)) throw rejectedByProvider(response);
    const payoutId = asString(data?.id);
    if (!isSuccess(httpStatus) || !payoutId) throw uncertainProviderFailure(response);
    return { payoutId };
  },

  async verifyPayout(payoutId: string): Promise<PayoutVerification> {
    const response = await callSasPay(`/payouts/${encodeURIComponent(payoutId)}/verify/`, { method: "GET" });
    const { httpStatus, data } = response;
    if (httpStatus === StatusCodes.NOT_FOUND) {
      return { status: "NOT_FOUND", currency: null, requestedAmount: null, debitedAmount: null, netAmount: null, feeChargeMode: null };
    }
    if (isExplicitRejection(httpStatus)) throw rejectedByProvider(response);
    if (!isSuccess(httpStatus) || !data) throw uncertainProviderFailure(response);
    const status = asString(data.status) as PayoutStatus | null;
    return {
      status: status && KNOWN_PAYOUT_STATUSES.has(status) ? status : "UNKNOWN",
      currency: asString(data.currency),
      requestedAmount: asString(data.requested_amount),
      debitedAmount: asString(data.debited_amount),
      netAmount: asString(data.net_amount),
      feeChargeMode: asString(data.fee_charge_mode),
    };
  },
};
