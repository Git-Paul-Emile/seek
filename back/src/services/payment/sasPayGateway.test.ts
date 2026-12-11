import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sasPayGateway } from "./sasPayGateway.js";
import { PaymentProviderError } from "./paymentGateway.js";

const SECRET = "whsec_test";
const MAINTENANT_SECONDES = 1_796_000_000;

const signer = (body: string, timestamp: number, secret = SECRET) =>
  createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");

const headers = (values: Record<string, string>) => (name: string) => values[name];

const reponse = (status: number, body: unknown) =>
  new Response(body === null ? "" : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(MAINTENANT_SECONDES * 1000);
  vi.stubEnv("SASPAY_API_KEY", "sk_test_123");
  vi.stubEnv("SASPAY_WEBHOOK_SECRET", SECRET);
  vi.stubEnv("SASPAY_FEE_CHARGE_MODE", "ADD_ON");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("SasPay : webhook", () => {
  // Forme documentée sur https://docs.saspay.me/api-reference/webhooks
  const body = JSON.stringify({
    event: "transaction.success",
    data: { id: "pay-1", reference: "TXN-2026-000456", status: "SUCCESS", amount: "25000.00", currency: "XOF" },
  });

  it("traduit un webhook signé en événement interne", () => {
    const event = sasPayGateway.parseWebhook(
      Buffer.from(body),
      headers({ "X-Webhook-Signature": signer(body, MAINTENANT_SECONDES), "X-Webhook-Timestamp": String(MAINTENANT_SECONDES) }),
    );

    expect(event).toEqual({ type: "PAYMENT_SUCCEEDED", paymentId: "pay-1" });
  });

  it("rejette une signature calculée avec un autre secret", () => {
    const event = sasPayGateway.parseWebhook(
      Buffer.from(body),
      headers({ "X-Webhook-Signature": signer(body, MAINTENANT_SECONDES, "autre"), "X-Webhook-Timestamp": String(MAINTENANT_SECONDES) }),
    );
    expect(event).toBeNull();
  });

  it("rejette un webhook de plus de 5 minutes (rejeu)", () => {
    const ancien = MAINTENANT_SECONDES - 301;
    const event = sasPayGateway.parseWebhook(
      Buffer.from(body),
      headers({ "X-Webhook-Signature": signer(body, ancien), "X-Webhook-Timestamp": String(ancien) }),
    );
    expect(event).toBeNull();
  });

  it("rejette un corps modifié après signature", () => {
    const event = sasPayGateway.parseWebhook(
      Buffer.from(body.replace("pay-1", "pay-2")),
      headers({ "X-Webhook-Signature": signer(body, MAINTENANT_SECONDES), "X-Webhook-Timestamp": String(MAINTENANT_SECONDES) }),
    );
    expect(event).toBeNull();
  });
});

describe("SasPay : appels API", () => {
  it("classe un refus 422 comme une session non créée", async () => {
    fetchMock.mockResolvedValue(reponse(422, { success: false, error: { code: "currency_country_mismatch" } }));

    const creation = sasPayGateway.createCheckoutSession({
      amount: 50000,
      currency: "XOF",
      customer: { email: "a@test.sn", name: "Awa" },
      description: "Loyer",
      returnUrl: "https://seek.test",
      internalTransactionId: "tx-1",
      kind: "rent",
      expiresAt: new Date("2026-12-07T12:30:00Z"),
    });

    await expect(creation).rejects.toMatchObject({ outcome: "NOT_CREATED" });
  });

  it("classe un timeout comme une création incertaine", async () => {
    fetchMock.mockRejectedValue(new DOMException("timeout", "TimeoutError"));

    const creation = sasPayGateway.createCheckoutSession({
      amount: 50000,
      currency: "XOF",
      customer: { email: "a@test.sn", name: "Awa" },
      description: "Loyer",
      returnUrl: "https://seek.test",
      internalTransactionId: "tx-1",
      kind: "rent",
      expiresAt: new Date("2026-12-07T12:30:00Z"),
    });

    await expect(creation).rejects.toBeInstanceOf(PaymentProviderError);
    await expect(creation).rejects.toMatchObject({ outcome: "UNCERTAIN" });
  });

  it("envoie le montant en chaîne décimale et les métadonnées de rapprochement", async () => {
    fetchMock.mockResolvedValue(reponse(201, { success: true, data: { id: "cs-1", checkout_url: "https://pay.saspay.me/cs-1" } }));

    const session = await sasPayGateway.createCheckoutSession({
      amount: 50000,
      currency: "XOF",
      customer: { email: "a@test.sn", name: "Awa" },
      description: "Loyer",
      returnUrl: "https://seek.test",
      internalTransactionId: "tx-1",
      kind: "rent",
      expiresAt: new Date("2026-12-07T12:30:00Z"),
    });

    const envoye = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
    expect(session).toEqual({ sessionId: "cs-1", checkoutUrl: "https://pay.saspay.me/cs-1" });
    expect(envoye.amount).toBe("50000.00");
    expect(envoye.fee_charge_mode).toBe("ADD_ON");
    expect(envoye.expires_at).toBe("2026-12-07T12:30:00.000Z");
    expect(envoye.metadata).toEqual({ seek_transaction_id: "tx-1", seek_payment_type: "rent" });
  });

  it("appelle la sandbox avec une clé de test et la production avec une clé live", async () => {
    fetchMock.mockResolvedValue(reponse(404, { success: false }));

    await sasPayGateway.verifyPayment("pay-1");
    vi.stubEnv("SASPAY_API_KEY", "sk_live_123");
    await sasPayGateway.verifyPayment("pay-1");

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe("https://sandbox-api.saspay.me/api/v1/payments/pay-1/verify/");
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe("https://api.saspay.me/api/v1/payments/pay-1/verify/");
  });

  it("considère une session déjà expirée (409 puis statut EXPIRED) comme fermée", async () => {
    fetchMock
      .mockResolvedValueOnce(reponse(409, { success: false, error: { code: "not_pending" } }))
      .mockResolvedValueOnce(reponse(200, { success: true, data: { id: "cs-1", status: "EXPIRED", transaction_id: null } }));
    await expect(sasPayGateway.cancelCheckoutSession("cs-1")).resolves.toBe("CLOSED");
  });

  it("refuse de fermer une session déjà payée (409 puis statut PAID)", async () => {
    fetchMock
      .mockResolvedValueOnce(reponse(409, { success: false, error: { code: "not_pending" } }))
      .mockResolvedValueOnce(reponse(200, { success: true, data: { id: "cs-1", status: "PAID", transaction_id: "pay-1" } }));
    await expect(sasPayGateway.cancelCheckoutSession("cs-1")).resolves.toBe("REFUSED");
  });

  it("lit le paiement associé dans le statut de session", async () => {
    fetchMock.mockResolvedValue(reponse(200, { success: true, data: { id: "cs-1", status: "PAID", transaction_id: "pay-1", transaction_status: "SUCCESS" } }));
    await expect(sasPayGateway.getCheckoutSessionStatus("cs-1")).resolves.toEqual({ state: "PAID", paymentId: "pay-1" });
  });

  it("signale un paiement inconnu au lieu de lever une erreur", async () => {
    fetchMock.mockResolvedValue(reponse(404, { success: false }));
    await expect(sasPayGateway.verifyPayment("cs-1")).resolves.toMatchObject({ status: "NOT_FOUND" });
  });

  it("lit les montants documentés de la vérification (requested, debited, net)", async () => {
    fetchMock.mockResolvedValue(
      reponse(200, {
        success: true,
        data: { status: "SUCCESS", currency: "XOF", requested_amount: "2500.00", debited_amount: "2537.50", net_amount: "2500.00", fee_charge_mode: "ADD_ON" },
      }),
    );
    await expect(sasPayGateway.verifyPayment("pay-1")).resolves.toEqual({
      status: "SUCCESS",
      currency: "XOF",
      requestedAmount: "2500.00",
      chargedAmount: "2537.50",
      netAmount: "2500.00",
    });
  });
});
