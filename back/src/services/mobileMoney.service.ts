import { StatusCodes } from "http-status-codes";
import { prisma } from "../config/database.js";
import { getFrontendBaseUrl } from "../config/external.js";
import { AppError } from "../utils/AppError.js";
import { estPaiementEnLigneDisponible, ouvrirSessionPaiement } from "./paiementEnLigne.service.js";
import { emitBadgeUpdate, emitTransactionStatus } from "./socket.service.js";

/** Une échéance dans l'un de ces statuts n'est plus à régler (déjà payée, annulée, ou réglée en attente de confirmation). */
const STATUTS_DEJA_REGLES = ["PAYE", "ANNULE", "EN_ATTENTE_CONFIRMATION"] as const;
export const MAX_MOIS_PAR_PAIEMENT_EN_LIGNE = 36;

export interface InitierPaiementLoyerParams {
  locataireId: string;
  /** Première échéance du paiement : la plus ancienne encore à régler. */
  echeanceId: string;
  /** Nombre d'échéances consécutives réglées en une fois, à partir de echeanceId. */
  nombreMois: number;
}

const libelleMois = (date: Date) => date.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });

const decrireLoyers = (dates: Date[], bienTitre: string | null): string => {
  const premiere = dates[0];
  const derniere = dates[dates.length - 1];
  const bien = bienTitre ?? "Seek";
  if (!premiere || !derniere || dates.length === 1) return `Loyer ${premiere ? libelleMois(premiere) : ""} - ${bien}`;
  return `Loyers de ${libelleMois(premiere)} à ${libelleMois(derniere)} (${dates.length} mois) - ${bien}`;
};

const memesEcheances = (a: unknown, b: string[]): boolean =>
  Array.isArray(a) && a.length === b.length && a.every((id, index) => id === b[index]);

/**
 * Ouvre une page de paiement en ligne pour une ou plusieurs échéances consécutives.
 * Règles : on paie dans l'ordre (aucune échéance antérieure ne reste à régler) et le montant
 * est toujours calculé côté serveur à partir de l'échéancier.
 */
export const initierPaiementMobileMoney = async (params: InitierPaiementLoyerParams) => {
  if (!estPaiementEnLigneDisponible()) {
    throw new AppError("Le paiement Mobile Money en ligne n'est pas encore configuré.", StatusCodes.SERVICE_UNAVAILABLE);
  }

  const echeance = await prisma.echeancierLoyer.findUnique({
    where: { id: params.echeanceId },
    include: { bail: { include: { bien: { select: { id: true, titre: true } } } } },
  });
  if (!echeance) throw new AppError("Échéance introuvable", StatusCodes.NOT_FOUND);
  if (echeance.locataireId !== params.locataireId) throw new AppError("Accès refusé", StatusCodes.FORBIDDEN);
  if (echeance.statut === "PAYE" || echeance.statut === "ANNULE") {
    throw new AppError("Cette échéance est déjà soldée ou annulée", StatusCodes.BAD_REQUEST);
  }
  if (echeance.statut === "EN_ATTENTE_CONFIRMATION") {
    throw new AppError("Cette échéance a déjà été déclarée et attend une confirmation.", StatusCodes.CONFLICT);
  }

  // Les échéances à régler du bail, de la plus ancienne à la plus récente.
  const aRegler = await prisma.echeancierLoyer.findMany({
    where: { bailId: echeance.bailId, statut: { notIn: [...STATUTS_DEJA_REGLES] } },
    orderBy: { dateEcheance: "asc" },
    select: { id: true, montant: true, dateEcheance: true },
  });
  const premiere = aRegler[0];
  if (!premiere) throw new AppError("Aucune échéance à régler", StatusCodes.BAD_REQUEST);
  if (premiere.id !== echeance.id) {
    throw new AppError(`Réglez d'abord le loyer de ${libelleMois(premiere.dateEcheance)}.`, StatusCodes.BAD_REQUEST);
  }
  const selection = aRegler.slice(0, params.nombreMois);
  if (selection.length < params.nombreMois) {
    throw new AppError(`Il ne reste que ${aRegler.length} loyer(s) à régler.`, StatusCodes.BAD_REQUEST);
  }

  // Les coordonnées sont lues depuis le compte, jamais depuis le formulaire de paiement.
  const locataire = await prisma.locataire.findUnique({
    where: { id: params.locataireId },
    select: { telephone: true, email: true, prenom: true, nom: true },
  });
  if (!locataire) throw new AppError("Compte locataire introuvable.", StatusCodes.NOT_FOUND);
  if (!locataire.email) {
    throw new AppError("Ajoutez une adresse e-mail à votre compte locataire avant de payer en ligne.", StatusCodes.BAD_REQUEST);
  }

  const echeanceIds = selection.map((item) => item.id);
  const montant = selection.reduce((somme, item) => somme + item.montant, 0);
  const bienTitre = echeance.bail.bien.titre;

  const session = await ouvrirSessionPaiement({
    critere: { types: ["PAIEMENT_LOYER"], echeanceId: echeance.id, locataireId: params.locataireId },
    // Une session n'est reprise que pour exactement les mêmes mois.
    estReutilisable: (enAttente) => memesEcheances(enAttente.metadata.echeance_ids ?? [enAttente.echeanceId], echeanceIds),
    transaction: {
      proprietaireId: echeance.proprietaireId,
      type: "PAIEMENT_LOYER",
      montant,
      devise: "XOF",
      bienId: echeance.bienId,
      bailId: echeance.bailId,
      echeanceId: echeance.id,
      locataireId: params.locataireId,
      dateEcheance: echeance.dateEcheance,
      metadata: { seek_payment_type: "rent", echeance_ids: echeanceIds },
    },
    checkout: {
      customer: { email: locataire.email, name: `${locataire.prenom} ${locataire.nom}`, phone: locataire.telephone },
      description: decrireLoyers(selection.map((item) => item.dateEcheance), bienTitre),
      kind: "rent",
      construireReturnUrl: (transactionId) => `${getFrontendBaseUrl()}/locataire/paiements?paiement=${transactionId}`,
    },
  });

  if (!session.reutilisee) {
    emitTransactionStatus({
      transactionId: session.transactionId,
      proprietaireId: echeance.proprietaireId,
      statut: "EN_ATTENTE",
      montant,
      type: "PAIEMENT_LOYER",
      bienId: echeance.bienId,
      updatedAt: new Date().toISOString(),
    });
    emitBadgeUpdate(echeance.proprietaireId).catch(() => undefined);
  }

  return { transactionId: session.transactionId, checkoutUrl: session.checkoutUrl, statut: "EN_ATTENTE" as const, nombreMois: echeanceIds.length, montant };
};
