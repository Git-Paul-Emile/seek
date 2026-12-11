import type { EmailSender } from "./emailSender.js";
import { resendEmailSender } from "./resendEmailSender.js";
import { smtpEmailSender } from "./smtpEmailSender.js";

const FOURNISSEURS: Record<string, EmailSender> = {
  smtp: smtpEmailSender,
  resend: resendEmailSender,
};
const FOURNISSEUR_PAR_DEFAUT = "smtp";

/**
 * Fournisseur d'e-mails actif, choisi par EMAIL_PROVIDER (smtp ou resend).
 * SMTP par défaut : Resend exige un nom de domaine vérifié pour écrire à d'autres adresses que celle du compte.
 */
export const getEmailSender = (): EmailSender => {
  const choix = process.env.EMAIL_PROVIDER?.trim().toLowerCase() || FOURNISSEUR_PAR_DEFAUT;
  const fournisseur = FOURNISSEURS[choix];
  if (!fournisseur) throw new Error(`EMAIL_PROVIDER inconnu : ${choix} (valeurs possibles : ${Object.keys(FOURNISSEURS).join(", ")})`);
  return fournisseur;
};

export * from "./emailSender.js";
