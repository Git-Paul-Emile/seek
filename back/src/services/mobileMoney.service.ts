import { StatusCodes } from "http-status-codes";
import { prisma } from "../config/database.js";
import { getFrontendBaseUrl } from "../config/external.js";
import { AppError } from "../utils/AppError.js";
import { createSasPayCheckoutSession, isSasPayConfigured } from "./sasPay.service.js";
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
  if (!isSasPayConfigured()) {
    throw new AppError("Le paiement Mobile Money en ligne n'est pas encore configuré.", StatusCodes.SERVICE_UNAVAILABLE);
  }
  if (!params.emailPayeur) {
    throw new AppError("Ajoutez une adresse e-mail à votre compte locataire avant de payer en ligne.", StatusCodes.BAD_REQUEST);
  }

  const pending = await prisma.transaction.findFirst({
    where: {
      echeanceId: params.echeanceId,
      locataireId: params.locataireId,
      type: "PAIEMENT_LOYER",
      provider: "SASPay",
      statut: "EN_ATTENTE",
    },
    orderBy: { dateInitiation: "desc" },
  });
  const pendingMetadata = pending?.metadata && typeof pending.metadata === "object"
    ? pending.metadata as Record<string, unknown>
    : null;
  if (pending && typeof pendingMetadata?.checkout_url === "string") {
    return { transactionId: pending.id, checkoutUrl: pendingMetadata.checkout_url, statut: "EN_ATTENTE" as const };
  }
  if (pending) {
    throw new AppError("Une session Mobile Money est déjà en préparation pour cette échéance.", StatusCodes.CONFLICT);
  }

  const transaction = await prisma.transaction.create({
    data: {
      proprietaireId: params.proprietaireId,
      type: "PAIEMENT_LOYER",
      statut: "EN_ATTENTE",
      montant: params.montant,
      devise: "XOF",
      modePaiement: "SASPay",
      provider: "SASPay",
      bienId: params.bienId,
      bailId: params.bailId,
      echeanceId: params.echeanceId,
      locataireId: params.locataireId,
      dateEcheance: params.dateEcheance,
      metadata: {
        seek_transaction_id: "",
        seek_payment_type: "rent",
      },
    },
  });

  try {
    const session = await createSasPayCheckoutSession({
      amount: params.montant,
      email: params.emailPayeur,
      name: params.nomPayeur,
      phone: params.telephonePayeur,
      description: `Loyer ${params.bienTitre ?? "Seek"}`,
      returnUrl: `${getFrontendBaseUrl()}/locataire/paiements?paiement=${transaction.id}`,
      metadata: {
        seek_transaction_id: transaction.id,
        seek_payment_type: "rent",
      },
    });

    await prisma.transaction.update({
      where: { id: transaction.id },
      data: {
        transactionId: session.id,
        metadata: {
          seek_transaction_id: transaction.id,
          seek_payment_type: "rent",
          checkout_url: session.checkoutUrl,
        },
      },
    });

    emitTransactionStatus({
      transactionId: transaction.id,
      proprietaireId: params.proprietaireId,
      statut: "EN_ATTENTE",
      montant: params.montant,
      type: "PAIEMENT_LOYER",
      bienId: params.bienId,
      updatedAt: new Date().toISOString(),
    });
    emitBadgeUpdate(params.proprietaireId).catch(() => undefined);

    return { transactionId: transaction.id, checkoutUrl: session.checkoutUrl, statut: "EN_ATTENTE" as const };
  } catch (error) {
    await prisma.transaction.update({ where: { id: transaction.id }, data: { statut: "ECHEC" } });
    throw error;
  }
};
