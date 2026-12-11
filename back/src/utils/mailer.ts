import { getEmailSender, type EmailMessage } from "../services/email/index.js";

/**
 * Point d'entrée historique des envois d'e-mails, conservé pour les services existants.
 * Lève EmailDeliveryError si l'envoi échoue : les appelants décident s'il est bloquant.
 */
export const sendMail = (options: EmailMessage): Promise<{ id: string }> => getEmailSender().send(options);
