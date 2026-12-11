/**
 * Contrat interne d'envoi d'e-mails transactionnels.
 * Le code métier ne connaît que ce contrat, jamais le fournisseur (voir rules/10-stack/external-services.md).
 */

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface EmailSender {
  readonly providerName: string;
  isConfigured(): boolean;
  /** Envoie l'e-mail et retourne l'identifiant attribué par le fournisseur. Lève EmailDeliveryError en cas d'échec. */
  send(message: EmailMessage): Promise<{ id: string }>;
}

export class EmailDeliveryError extends Error {
  constructor(
    message: string,
    /** Code d'erreur du fournisseur, pour les logs et le diagnostic. */
    public readonly code: string | null = null,
  ) {
    super(message);
    this.name = "EmailDeliveryError";
  }
}
