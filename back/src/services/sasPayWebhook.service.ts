import { prisma } from "../config/database.js";
import type { Prisma } from "../generated/prisma/client.js";
import { verifySasPayPayment } from "./sasPay.service.js";

type JsonRecord = Record<string, unknown>;

const asRecord = (value: unknown): JsonRecord | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as JsonRecord
    : null;

const asString = (value: unknown): string | null =>
  typeof value === "string" && value.length > 0 ? value : null;

const isPositiveDecimal = (value: string | null): value is string =>
  Boolean(value && /^\d+(?:\.\d{1,2})?$/.test(value) && Number(value) > 0);

const getTransactionId = (data: JsonRecord): string | null => {
  const metadata = asRecord(data.metadata);
  return asString(metadata?.seek_transaction_id) ?? asString(data.seek_transaction_id);
};

const getPaymentId = (data: JsonRecord): string | null =>
  asString(data.id) ?? asString(data.payment_id) ?? asString(data.transaction_id);

const getCheckoutSessionId = (data: JsonRecord): string | null =>
  asString(data.checkout_session_id) ?? asString(data.session_id);

const getEventData = (body: unknown): { event: string | null; data: JsonRecord | null } => {
  const root = asRecord(body);
  return {
    event: asString(root?.event),
    data: asRecord(root?.data),
  };
};

const updateFailedTransaction = async (transactionId: string, paymentId: string | null) => {
  await prisma.transaction.updateMany({
    where: { id: transactionId, statut: "EN_ATTENTE" },
    data: {
      statut: "ECHEC",
      ...(paymentId ? { transactionId: paymentId } : {}),
      dateConfirmation: new Date(),
    },
  });
};

const activatePremium = async (
  tx: Prisma.TransactionClient,
  transaction: {
    id: string;
    bienId: string | null;
    proprietaireId: string;
    montant: number;
    metadata: unknown;
    transactionId: string | null;
  },
  paymentId: string,
) => {
  const metadata = asRecord(transaction.metadata);
  const formuleId = asString(metadata?.formule_id);
  const formuleNom = asString(metadata?.formule_nom);
  const dureeJours = Number(metadata?.duree_jours);
  if (!transaction.bienId || !formuleId || !formuleNom || !Number.isInteger(dureeJours) || dureeJours <= 0) return;

  const bien = await tx.bien.findFirst({
    where: { id: transaction.bienId, proprietaireId: transaction.proprietaireId },
    select: { id: true, titre: true, estMisEnAvant: true, dateFinPromotion: true },
  });
  if (!bien) return;

  const now = new Date();
  const dateDebut = bien.estMisEnAvant && bien.dateFinPromotion && bien.dateFinPromotion > now
    ? bien.dateFinPromotion
    : now;
  const dateFin = new Date(dateDebut.getTime() + dureeJours * 24 * 60 * 60 * 1000);

  await tx.promotionHistory.create({
    data: {
      bienId: bien.id,
      proprietaireId: transaction.proprietaireId,
      transactionId: transaction.id,
      formuleId,
      formuleNom,
      dureeJours,
      montant: transaction.montant,
      dateDebut,
      dateFin,
      modePaiement: "SASPay",
      reference: paymentId,
      statut: "ACTIVE",
    },
  });

  await tx.bien.update({
    where: { id: bien.id },
    data: {
      estMisEnAvant: true,
      dateDebutPromotion: bien.estMisEnAvant && bien.dateFinPromotion && bien.dateFinPromotion > now
        ? undefined
        : now,
      dateFinPromotion: dateFin,
    },
  });
};

export const traiterWebhookSasPay = async (body: unknown): Promise<void> => {
  const { event, data } = getEventData(body);
  if (!event || !data) return;

  const metadataTransactionId = getTransactionId(data);
  const checkoutSessionId = getCheckoutSessionId(data);
  const mappedTransaction = metadataTransactionId
    ? null
    : checkoutSessionId
      ? await prisma.transaction.findFirst({
          where: { transactionId: checkoutSessionId, provider: "SASPay" },
          select: { id: true },
        })
      : null;
  const internalTransactionId = metadataTransactionId ?? mappedTransaction?.id ?? null;
  const providerPaymentId = getPaymentId(data);
  if (!internalTransactionId) return;

  if (event === "transaction.failed" || event === "transaction.cancelled") {
    await updateFailedTransaction(internalTransactionId, providerPaymentId);
    return;
  }
  if (event !== "transaction.success" || !providerPaymentId) return;

  const pendingTransaction = await prisma.transaction.findUnique({ where: { id: internalTransactionId } });
  if (!pendingTransaction || pendingTransaction.statut !== "EN_ATTENTE") return;

  const verification = await verifySasPayPayment(providerPaymentId);
  if (verification.status === "FAILED") {
    await updateFailedTransaction(internalTransactionId, providerPaymentId);
    return;
  }
  if (verification.status !== "SUCCESS") {
    throw new Error("SASPay payment is not final yet");
  }
  if (verification.currency !== pendingTransaction.devise || !isPositiveDecimal(verification.netAmount)) {
    throw new Error("SASPay verification details do not match the pending transaction");
  }

  await prisma.$transaction(async (tx) => {
    const transaction = await tx.transaction.findUnique({ where: { id: internalTransactionId } });
    if (!transaction || transaction.statut !== "EN_ATTENTE") return;

    const claimed = await tx.transaction.updateMany({
      where: { id: transaction.id, statut: "EN_ATTENTE" },
      data: {
        statut: "CONFIRME",
        transactionId: providerPaymentId,
        reference: `SASPAY-${providerPaymentId}`,
        dateConfirmation: new Date(),
        metadata: {
          ...(asRecord(transaction.metadata) ?? {}),
          saspay_currency: verification.currency,
          saspay_net_amount: verification.netAmount,
          ...(isPositiveDecimal(verification.charged) ? { saspay_charged: verification.charged } : {}),
        } as Prisma.InputJsonValue,
      },
    });
    if (claimed.count !== 1) return;

    if (transaction.type === "PAIEMENT_LOYER" && transaction.echeanceId) {
      const now = new Date();
      const updated = await tx.echeancierLoyer.updateMany({
        where: { id: transaction.echeanceId, statut: { notIn: ["PAYE", "ANNULE"] } },
        data: {
          statut: "EN_ATTENTE_CONFIRMATION",
          datePaiement: now,
          modePaiement: "SASPay",
          reference: providerPaymentId,
          sourceEnregistrement: "SASPAY",
          confirmeParProprietaire: false,
          dateConfirmation: null,
        },
      });
      if (updated.count === 1) {
        const message = "Paiement Mobile Money validé par SASPay. L'échéance attend la confirmation de réception du propriétaire.";
        await tx.messageInterne.create({
          data: {
            proprietaireId: transaction.proprietaireId,
            bailId: transaction.bailId,
            bienId: transaction.bienId,
            titre: "Paiement Mobile Money à confirmer",
            corps: message,
            type: "PAIEMENT_LOYER_SASPAY",
          },
        });
        if (transaction.locataireId) {
          await tx.messageInterneLocataire.create({
            data: {
              locataireId: transaction.locataireId,
              bailId: transaction.bailId,
              bienId: transaction.bienId,
              titre: "Paiement Mobile Money accepté",
              corps: "SASPay a confirmé votre paiement. Votre échéance sera soldée après confirmation de réception par le propriétaire.",
              type: "PAIEMENT_LOYER_SASPAY",
            },
          });
        }
      }
      return;
    }

    if (transaction.type === "PAIEMENT_PREMIUM" || transaction.type === "PAIEMENT_PROMOTION" || transaction.type === "MISE_EN_AVANT") {
      await activatePremium(tx, transaction, providerPaymentId);
    }
  });

};
