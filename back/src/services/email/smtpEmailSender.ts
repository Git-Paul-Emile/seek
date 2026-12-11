import nodemailer, { type Transporter } from "nodemailer";
import { EmailDeliveryError, type EmailMessage, type EmailSender } from "./emailSender.js";

/**
 * Adapter SMTP (nodemailer), utilisé tant que SEEK n'a pas de nom de domaine vérifié chez Resend.
 * Seul fichier du projet qui connaît nodemailer.
 */

const PORT_PAR_DEFAUT = 587;
/** Le port 465 utilise TLS dès la connexion ; les autres (587) passent en TLS via STARTTLS. */
const PORT_TLS_IMPLICITE = 465;
const DELAI_CONNEXION_MS = 15_000;
const EXPEDITEUR_PAR_DEFAUT = "Seek Immobilier <noreply@seek.sn>";

interface ConfigurationSmtp {
  host: string;
  port: number;
  user: string;
  pass: string;
}

const lireConfiguration = (): ConfigurationSmtp | null => {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  if (!host || !user || !pass) return null;
  const port = Number(process.env.SMTP_PORT?.trim() || PORT_PAR_DEFAUT);
  return { host, user, pass, port: Number.isInteger(port) && port > 0 ? port : PORT_PAR_DEFAUT };
};

let transporteur: Transporter | null = null;
let cleConfiguration: string | null = null;

/** Transporteur créé à la demande, et recréé si la configuration change. */
const obtenirTransporteur = (configuration: ConfigurationSmtp): Transporter => {
  const cle = `${configuration.host}:${configuration.port}:${configuration.user}`;
  if (!transporteur || cleConfiguration !== cle) {
    transporteur = nodemailer.createTransport({
      host: configuration.host,
      port: configuration.port,
      secure: configuration.port === PORT_TLS_IMPLICITE,
      auth: { user: configuration.user, pass: configuration.pass },
      connectionTimeout: DELAI_CONNEXION_MS,
      greetingTimeout: DELAI_CONNEXION_MS,
      socketTimeout: DELAI_CONNEXION_MS,
    });
    cleConfiguration = cle;
  }
  return transporteur;
};

export const smtpEmailSender: EmailSender = {
  providerName: "SMTP",

  isConfigured(): boolean {
    return lireConfiguration() !== null;
  },

  async send(message: EmailMessage): Promise<{ id: string }> {
    const configuration = lireConfiguration();
    if (!configuration) {
      throw new EmailDeliveryError("L'envoi d'e-mails n'est pas configuré (SMTP_HOST, SMTP_USER ou SMTP_PASS absent).", "not_configured");
    }
    try {
      const resultat = await obtenirTransporteur(configuration).sendMail({
        from: process.env.EMAIL_FROM?.trim() || EXPEDITEUR_PAR_DEFAUT,
        to: message.to,
        subject: message.subject,
        html: message.html,
        ...(message.text ? { text: message.text } : {}),
      });
      return { id: String(resultat.messageId) };
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : null;
      throw new EmailDeliveryError(`Le serveur SMTP a refusé l'e-mail : ${error instanceof Error ? error.message : "erreur inconnue"}`, code);
    }
  },
};
