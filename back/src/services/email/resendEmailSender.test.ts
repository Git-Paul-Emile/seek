import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const envoyer = vi.hoisted(() => vi.fn());

vi.mock("resend", () => ({
  // Fonction classique : le SDK est instancié avec `new Resend(cle)`.
  Resend: vi.fn().mockImplementation(function () {
    return { emails: { send: envoyer } };
  }),
}));

import { resendEmailSender } from "./resendEmailSender.js";
import { EmailDeliveryError } from "./emailSender.js";

const message = { to: "locataire@test.sn", subject: "Votre contrat", html: "<p>Bonjour</p>", text: "Bonjour" };

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "re_test_123");
  vi.stubEnv("EMAIL_FROM", "Seek <noreply@seek.sn>");
  envoyer.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("envoi d'e-mails par Resend", () => {
  it("envoie avec l'expéditeur configuré et retourne l'identifiant Resend", async () => {
    envoyer.mockResolvedValue({ data: { id: "email-1" }, error: null });

    await expect(resendEmailSender.send(message)).resolves.toEqual({ id: "email-1" });
    expect(envoyer.mock.calls[0]?.[0]).toMatchObject({ from: "Seek <noreply@seek.sn>", to: ["locataire@test.sn"], subject: "Votre contrat" });
  });

  it("transforme une erreur renvoyée par Resend en EmailDeliveryError (le SDK ne lève pas d'exception)", async () => {
    envoyer.mockResolvedValue({ data: null, error: { name: "validation_error", message: "Invalid `from` field", statusCode: 403 } });

    await expect(resendEmailSender.send(message)).rejects.toMatchObject({ name: "EmailDeliveryError", code: "validation_error" });
  });

  it("refuse d'envoyer sans clé API", async () => {
    vi.stubEnv("RESEND_API_KEY", "");

    expect(resendEmailSender.isConfigured()).toBe(false);
    await expect(resendEmailSender.send(message)).rejects.toBeInstanceOf(EmailDeliveryError);
    expect(envoyer).not.toHaveBeenCalled();
  });
});
