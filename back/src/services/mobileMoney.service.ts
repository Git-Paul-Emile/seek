import { StatusCodes } from "http-status-codes";
import { getFrontendBaseUrl } from "../config/external.js";
import { AppError } from "../utils/AppError.js";
import { estPaiementEnLigneDisponible, ouvrirSessionPaiement } from "./paiementEnLigne.service.js";
import { emitBadgeUpdate, emitTransactionStatus } from "./socket.service.js";

export interface InitierPaiementParams {
  montant: number;
  dateEcheance: Date;
  emailPayeur: string;
  nomPayeur: string;
  telephonePayeur: string;
  echeanceId: string;
  bailId: string;
  bienId: string;
  bienTitre: string | null;
  locataireId: string;
  proprietaireId: string;
}

export const initierPaiementMobileMoney = async (params: InitierPaiementParams) => {
  if (!estPaiementEnLigneDisponible()) {
    throw new AppError("Le paiement Mobile Money en ligne n'est pas encore configuré.", StatusCodes.SERVICE_UNAVAILABLE);
  }
  if (!params.emailPayeur) {
    throw new AppError("Ajoutez une adresse e-mail à votre compte locataire avant de payer en ligne.", StatusCodes.BAD_REQUEST);
  }

  const session = await ouvrirSessionPaiement({
    critere: { types: ["PAIEMENT_LOYER"], echeanceId: params.echeanceId, locataireId: params.locataireId },
    transaction: {
      proprietaireId: params.proprietaireId,
      type: "PAIEMENT_LOYER",
      montant: params.montant,
      devise: "XOF",
      bienId: params.bienId,
      bailId: params.bailId,
      echeanceId: params.echeanceId,
      locataireId: params.locataireId,
      dateEcheance: params.dateEcheance,
      metadata: { seek_payment_type: "rent" },
    },
    checkout: {
      customer: { email: params.emailPayeur, name: params.nomPayeur, phone: params.telephonePayeur },
      description: `Loyer ${params.bienTitre ?? "Seek"}`,
      kind: "rent",
      construireReturnUrl: (transactionId) => `${getFrontendBaseUrl()}/locataire/paiements?paiement=${transactionId}`,
    },
  });

  if (!session.reutilisee) {
    emitTransactionStatus({
      transactionId: session.transactionId,
      proprietaireId: params.proprietaireId,
      statut: "EN_ATTENTE",
      montant: params.montant,
      type: "PAIEMENT_LOYER",
      bienId: params.bienId,
      updatedAt: new Date().toISOString(),
    });
    emitBadgeUpdate(params.proprietaireId).catch(() => undefined);
  }

  return { transactionId: session.transactionId, checkoutUrl: session.checkoutUrl, statut: "EN_ATTENTE" as const };
};
