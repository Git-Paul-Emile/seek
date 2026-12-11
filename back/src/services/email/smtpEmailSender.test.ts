import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const envoyerSmtp = vi.hoisted(() => vi.fn());
const creerTransport = vi.hoisted(() => vi.fn());

vi.mock("nodemailer", () => ({ default: { createTransport: creerTransport } }));

import { smtpEmailSender } from "./smtpEmailSender.js";
import { getEmailSender } from "./index.js";
import { EmailDeliveryError } from "./emailSender.js";

const message = { to: "proprietaire@test.sn", subject: "Nouvelle demande", html: "<p>Bonjour</p>" };

beforeEach(() => {
  vi.stubEnv("SMTP_HOST", "smtp.gmail.com");
  vi.stubEnv("SMTP_PORT", "587");
  vi.stubEnv("SMTP_USER", "seek@test.sn");
  vi.stubEnv("SMTP_PASS", "mot-de-passe-application");
  vi.stubEnv("EMAIL_FROM", "Seek <noreply@seek.sn>");
  envoyerSmtp.mockReset();
  creerTransport.mockReset();
  creerTransport.mockReturnValue({ sendMail: envoyerSmtp });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("envoi d'e-mails par SMTP", () => {
  it("envoie avec l'expéditeur configuré, en STARTTLS sur le port 587", async () => {
    envoyerSmtp.mockResolvedValue({ messageId: "<abc@gmail.com>" });

    await expect(smtpEmailSender.send(message)).resolves.toEqual({ id: "<abc@gmail.com>" });
    expect(creerTransport.mock.calls[0]?.[0]).toMatchObject({ host: "smtp.gmail.com", port: 587, secure: false });
    expect(envoyerSmtp.mock.calls[0]?.[0]).toMatchObject({ from: "Seek <noreply@seek.sn>", to: "proprietaire@test.sn" });
  });

  it("traduit un refus du serveur SMTP en EmailDeliveryError", async () => {
    envoyerSmtp.mockRejectedValue(Object.assign(new Error("Invalid login"), { code: "EAUTH" }));

    await expect(smtpEmailSender.send(message)).rejects.toMatchObject({ name: "EmailDeliveryError", code: "EAUTH" });
  });

  it("refuse d'envoyer sans identifiants SMTP", async () => {
    vi.stubEnv("SMTP_PASS", "");

    expect(smtpEmailSender.isConfigured()).toBe(false);
    await expect(smtpEmailSender.send(message)).rejects.toBeInstanceOf(EmailDeliveryError);
    expect(envoyerSmtp).not.toHaveBeenCalled();
  });
});

describe("choix du fournisseur d'e-mails", () => {
  it("utilise SMTP par défaut et Resend sur demande", () => {
    vi.stubEnv("EMAIL_PROVIDER", "");
    expect(getEmailSender().providerName).toBe("SMTP");
    vi.stubEnv("EMAIL_PROVIDER", "resend");
    expect(getEmailSender().providerName).toBe("Resend");
  });

  it("refuse un fournisseur inconnu plutôt que de ne rien envoyer en silence", () => {
    vi.stubEnv("EMAIL_PROVIDER", "sendgrid");
    expect(() => getEmailSender()).toThrow(/EMAIL_PROVIDER inconnu/);
  });
});
