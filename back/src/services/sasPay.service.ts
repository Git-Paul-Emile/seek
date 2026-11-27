import { createHmac, timingSafeEqual } from "node:crypto";
import { AppError } from "../utils/AppError.js";
import { StatusCodes } from "http-status-codes";

const API_BASE_URL = "https://api.saspay.me/api/v1";
const TIMEOUT_MS = 15_000;

type SasPayEnvelope<T> = {
  success?: boolean;
  data?: T;
};

type CheckoutSession = {
  id?: string;
  checkout_url?: string;
};

export interface CreateCheckoutSessionParams {
  amount: number;
  email: string;
  name: string;
  phone?: string | null;
  description: string;
  returnUrl: string;
  metadata: Record<string, string>;
}

export interface SasPayCheckoutSession {
  id: string;
  checkoutUrl: string;
}

const getApiKey = (): string => {
  const apiKey = process.env.SASPAY_API_KEY?.trim();
  if (!apiKey) {
    throw new AppError("Le paiement en ligne n'est pas configuré.", StatusCodes.SERVICE_UNAVAILABLE);
  }
  return apiKey;
};

export const isSasPayConfigured = (): boolean =>
  Boolean(
    process.env.SASPAY_API_KEY?.trim()
    && process.env.SASPAY_WEBHOOK_SECRET?.trim()
    && ["ADD_ON", "DEDUCTED"].includes(process.env.SASPAY_FEE_CHARGE_MODE?.trim() ?? ""),
  );

const amountAsDecimal = (amount: number): string => {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new AppError("Le montant du paiement est invalide.", StatusCodes.BAD_REQUEST);
  }
  return amount.toFixed(2);
};

const requestSasPay = async <T>(path: string, init: RequestInit): Promise<T> => {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new AppError("SASPay est temporairement indisponible. Réessayez dans quelques instants.", 502);
  }

  let payload: SasPayEnvelope<T>;
  try {
    payload = (await response.json()) as SasPayEnvelope<T>;
  } catch {
    throw new AppError("La réponse de SASPay est invalide.", 502);
  }

  if (!response.ok || payload.success !== true || !payload.data) {
    if (response.status === 401 || response.status === 403) {
      throw new AppError("La configuration du paiement SASPay doit être vérifiée.", StatusCodes.SERVICE_UNAVAILABLE);
    }
    if (response.status === 422) {
      throw new AppError("SASPay ne peut pas traiter ce paiement avec la configuration actuelle.", StatusCodes.UNPROCESSABLE_ENTITY);
    }
    if (response.status === 429) {
      throw new AppError("Trop de demandes de paiement. Réessayez dans quelques instants.", StatusCodes.TOO_MANY_REQUESTS);
    }
    throw new AppError("SASPay n'a pas pu traiter la demande de paiement.", 502);
  }

  return payload.data;
};

export const createSasPayCheckoutSession = async (
  params: CreateCheckoutSessionParams,
): Promise<SasPayCheckoutSession> => {
  const apiKey = getApiKey();
  const country = process.env.SASPAY_COUNTRY?.trim() || "SN";
  const currency = process.env.SASPAY_CURRENCY?.trim() || "XOF";
  const feeChargeMode = process.env.SASPAY_FEE_CHARGE_MODE?.trim();
  if (feeChargeMode !== "ADD_ON" && feeChargeMode !== "DEDUCTED") {
    throw new AppError("La configuration des frais SASPay est invalide.", StatusCodes.SERVICE_UNAVAILABLE);
  }

  const data = await requestSasPay<CheckoutSession>("/checkout-sessions/", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: amountAsDecimal(params.amount),
      currency,
      country,
      description: params.description,
      customer_email: params.email,
      customer_name: params.name,
      ...(params.phone ? { customer_phone: params.phone } : {}),
      return_url: params.returnUrl,
      fee_charge_mode: feeChargeMode,
      metadata: params.metadata,
    }),
  });

  if (!data.id || !data.checkout_url) {
    throw new AppError("SASPay n'a pas retourné de lien de paiement exploitable.", 502);
  }

  return { id: data.id, checkoutUrl: data.checkout_url };
};

export const verifySasPayPayment = async (paymentId: string): Promise<{
  status: string;
  currency: string | null;
  netAmount: string | null;
  charged: string | null;
}> => {
  const apiKey = getApiKey();
  const verification = await requestSasPay<{
    status?: string;
    currency?: string;
    net_amount?: string;
    charged?: string;
  }>(
    `/payments/${encodeURIComponent(paymentId)}/verify/`,
    { method: "GET", headers: { Authorization: `Bearer ${apiKey}` } },
  );
  return {
    status: verification.status ?? "UNKNOWN",
    currency: verification.currency ?? null,
    netAmount: verification.net_amount ?? null,
    charged: verification.charged ?? null,
  };
};

export const isValidSasPayWebhook = (
  rawBody: Buffer,
  signature: string | undefined,
  timestamp: string | undefined,
  secret: string | undefined,
): boolean => {
  if (!signature || !/^[a-f\d]{64}$/i.test(signature) || !timestamp || !secret || !/^\d+$/.test(timestamp)) return false;
  const timestampSeconds = Number(timestamp);
  if (!Number.isSafeInteger(timestampSeconds) || Math.abs(Date.now() / 1000 - timestampSeconds) > 300) return false;

  const expected = createHmac("sha256", secret).update(`${timestamp}.`).update(rawBody).digest();
  let supplied: Buffer;
  try {
    supplied = Buffer.from(signature, "hex");
  } catch {
    return false;
  }
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
};
