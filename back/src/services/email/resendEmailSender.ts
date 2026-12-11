import { Resend } from "resend";
import { EmailDeliveryError, type EmailMessage, type EmailSender } from "./emailSender.js";

/**
 * Adapter Resend. Seul fichier du projet qui connaît l'API Resend.
 * Le SDK ne lève pas d'exception : il renvoie { data, error }, que l'on traduit en EmailDeliveryError.
 */

const TIMEOUT_MS = 15_000;
const EXPEDITEUR_PAR_DEFAUT = "Seek Immobilier <noreply@seek.sn>";

let client: Resend | null = null;
let cleDuClient: string | null = null;

const lireCle = (): string | null => process.env.RESEND_API_KEY?.trim() || null;

/** Client créé à la demande : la clé peut être absente en développement et dans les tests. */
const obtenirClient = (cle: string): Resend => {
  if (!client || cleDuClient !== cle) {
    client = new Resend(cle);
    cleDuClient = cle;
  }
  return client;
};

const avecDelai = async <T>(promesse: Promise<T>): Promise<T> => {
  let minuterie: NodeJS.Timeout | undefined;
  const delai = new Promise<never>((_, rejeter) => {
    minuterie = setTimeout(() => rejeter(new EmailDeliveryError("Resend n'a pas répondu à temps.", "timeout")), TIMEOUT_MS);
  });
  try {
    return await Promise.race([promesse, delai]);
  } finally {
    clearTimeout(minuterie);
  }
};

export const resendEmailSender: EmailSender = {
  providerName: "Resend",

  isConfigured(): boolean {
    return lireCle() !== null;
  },

  async send(message: EmailMessage): Promise<{ id: string }> {
    const cle = lireCle();
    if (!cle) throw new EmailDeliveryError("L'envoi d'e-mails n'est pas configuré (RESEND_API_KEY absente).", "not_configured");

    const { data, error } = await avecDelai(
      obtenirClient(cle).emails.send({
        from: process.env.EMAIL_FROM?.trim() || EXPEDITEUR_PAR_DEFAUT,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        ...(message.text ? { text: message.text } : {}),
      }),
    );
    if (error || !data) {
      throw new EmailDeliveryError(`Resend a refusé l'e-mail : ${error?.message ?? "réponse vide"}`, error?.name ?? null);
    }
    return { id: data.id };
  },
};
