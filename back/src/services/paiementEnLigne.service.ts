import { StatusCodes } from "http-status-codes";
import { AppError } from "../utils/AppError.js";
import { signalerErreur } from "../utils/monitoring.js";
import {
  getPaymentGateway,
  PaymentProviderError,
  type CheckoutRequest,
  type PaymentGateway,
} from "./payment/index.js";
import {
  paiementRepository,
  type CritereTransactionEnAttente,
  type NouvelleTransactionPaiement,
  type PaiementRepository,
  type TransactionPaiement,
} from "../repositories/paiement.repository.js";

/**
 * Ouverture et expiration des sessions de paiement en ligne (loyer et mise en avant).
 * Règles :
 * - une session récente et payable est réutilisée ;
 * - une session ancienne est fermée chez le fournisseur avant d'en ouvrir une nouvelle ;
 * - la réconciliation des sessions restées en attente vit dans paiementConfirmation.service.ts ;
 * - une transaction ne passe en ECHEC que si le fournisseur a explicitement refusé de créer la session.
 */

/** Durée pendant laquelle la page de paiement accepte un paiement (expires_at côté fournisseur). */
export const DUREE_VALIDITE_SESSION_MS = 30 * 60 * 1000;
/** Une session n'est réutilisée que s'il reste à l'utilisateur au moins 10 minutes pour payer. */
export const DUREE_REUTILISATION_SESSION_MS = 20 * 60 * 1000;
/** Délai laissé à une création de session en cours avant de la considérer comme abandonnée. */
export const DELAI_CREATION_SESSION_MS = 2 * 60 * 1000;

export interface DependancesPaiementEnLigne {
  gateway: PaymentGateway;
  repository: PaiementRepository;
  maintenant: () => Date;
}

const dependancesParDefaut = (): DependancesPaiementEnLigne => ({
  gateway: getPaymentGateway(),
  repository: paiementRepository,
  maintenant: () => new Date(),
});

export interface DemandeSessionPaiement {
  /** Identifie l'intention de paiement : une seule transaction en attente par intention. */
  critere: Omit<CritereTransactionEnAttente, "provider">;
  transaction: Omit<NouvelleTransactionPaiement, "provider">;
  /** Une session en attente n'est réutilisée que si ce prédicat l'accepte (par exemple même formule). */
  estReutilisable?: (transaction: TransactionPaiement) => boolean;
  checkout: Omit<CheckoutRequest, "internalTransactionId" | "amount" | "currency" | "returnUrl" | "expiresAt"> & {
    /** L'URL de retour contient l'identifiant de la transaction, connu seulement après sa création. */
    construireReturnUrl: (transactionId: string) => string;
  };
}

export interface MoyenPaiementEnLigne {
  id: string;
  nom: string;
  description: string;
}

export interface SessionPaiementOuverte {
  transactionId: string;
  checkoutUrl: string;
  reutilisee: boolean;
}

const lireChaine = (metadata: Record<string, unknown>, cle: string): string | null => {
  const valeur = metadata[cle];
  return typeof valeur === "string" && valeur.length > 0 ? valeur : null;
};

/** Ferme une transaction en attente devenue inutilisable. Lève une erreur si un paiement est peut-être en cours. */
const libererTransactionEnAttente = async (
  enAttente: TransactionPaiement,
  deps: DependancesPaiementEnLigne,
  motif: string,
): Promise<void> => {
  const maintenant = deps.maintenant();
  const sessionId = lireChaine(enAttente.metadata, "checkout_session_id");
  const age = maintenant.getTime() - enAttente.dateInitiation.getTime();

  if (!sessionId && age < DELAI_CREATION_SESSION_MS) {
    throw new AppError("Une session de paiement est déjà en préparation. Réessayez dans quelques instants.", StatusCodes.CONFLICT);
  }

  if (sessionId) {
    const fermeture = await deps.gateway.cancelCheckoutSession(sessionId);
    if (fermeture === "REFUSED") {
      throw new AppError(
        "Un paiement précédent est peut-être en cours de traitement. Réessayez dans quelques minutes.",
        StatusCodes.CONFLICT,
      );
    }
  }

  await deps.repository.cloturerSiEnAttente(enAttente.id, { statut: "ANNULE", motif, date: maintenant });
};

/** Clé de verrou d'une intention de paiement : la même échéance ou la même annonce donne la même clé. */
const cleIntention = (critere: DemandeSessionPaiement["critere"]): string =>
  ["paiement-en-ligne", critere.types.join(","), critere.echeanceId, critere.bienId, critere.locataireId, critere.proprietaireId]
    .map((partie) => partie ?? "")
    .join(":");

/** Une libération suivie d'une nouvelle réservation suffit ; au-delà, une autre demande concurrente est en cours. */
const ESSAIS_RESERVATION = 2;

const peutReutiliser = (
  enAttente: TransactionPaiement,
  demande: DemandeSessionPaiement,
  maintenant: Date,
): string | null => {
  const checkoutUrl = lireChaine(enAttente.metadata, "checkout_url");
  if (!checkoutUrl) return null;
  if (maintenant.getTime() - enAttente.dateInitiation.getTime() >= DUREE_REUTILISATION_SESSION_MS) return null;
  if (demande.estReutilisable && !demande.estReutilisable(enAttente)) return null;
  return checkoutUrl;
};

export const estPaiementEnLigneDisponible = (gateway: PaymentGateway = getPaymentGateway()): boolean =>
  gateway.isConfigured();

export const getMoyensPaiementEnLigne = (gateway: PaymentGateway = getPaymentGateway()): MoyenPaiementEnLigne[] =>
  gateway.isConfigured()
    ? [{ id: gateway.providerName.toLowerCase(), nom: gateway.providerName, description: "Mobile Money via une page de paiement sécurisée" }]
    : [];

export const ouvrirSessionPaiement = async (
  demande: DemandeSessionPaiement,
  deps: DependancesPaiementEnLigne = dependancesParDefaut(),
): Promise<SessionPaiementOuverte> => {
  if (!deps.gateway.isConfigured()) {
    throw new AppError("Le paiement en ligne n'est pas encore configuré.", StatusCodes.SERVICE_UNAVAILABLE);
  }
  const provider = deps.gateway.providerName;
  const verrou = cleIntention(demande.critere);

  let transaction: TransactionPaiement | null = null;
  for (let essai = 0; essai < ESSAIS_RESERVATION && !transaction; essai += 1) {
    const reservation = await deps.repository.reserverIntention(
      verrou,
      { ...demande.critere, provider },
      { ...demande.transaction, provider },
    );
    if ("creee" in reservation) {
      transaction = reservation.creee;
      break;
    }
    const checkoutUrl = peutReutiliser(reservation.existante, demande, deps.maintenant());
    if (checkoutUrl) return { transactionId: reservation.existante.id, checkoutUrl, reutilisee: true };
    await libererTransactionEnAttente(reservation.existante, deps, "session_remplacee");
  }
  if (!transaction) {
    throw new AppError("Une session de paiement est déjà en préparation. Réessayez dans quelques instants.", StatusCodes.CONFLICT);
  }

  try {
    const { construireReturnUrl, ...checkout } = demande.checkout;
    const session = await deps.gateway.createCheckoutSession({
      ...checkout,
      returnUrl: construireReturnUrl(transaction.id),
      expiresAt: new Date(deps.maintenant().getTime() + DUREE_VALIDITE_SESSION_MS),
      amount: transaction.montant,
      currency: transaction.devise,
      internalTransactionId: transaction.id,
    });
    await deps.repository.enregistrerSession(transaction.id, session);
    return { transactionId: transaction.id, checkoutUrl: session.checkoutUrl, reutilisee: false };
  } catch (error) {
    const refusExplicite = error instanceof PaymentProviderError && error.outcome === "NOT_CREATED";
    if (error instanceof PaymentProviderError) {
      signalerErreur(error, "paiement.creation_session_echec", {
        transactionId: transaction.id,
        issue: error.outcome,
        httpStatus: error.detail.httpStatus,
        code: error.detail.code,
      });
    }
    // Sans refus explicite, la session existe peut-être : ANNULE libère l'intention,
    // et un succès tardif reste crédité (voir paiementConfirmation.service.ts).
    await deps.repository.cloturerSiEnAttente(transaction.id, {
      statut: refusExplicite ? "ECHEC" : "ANNULE",
      motif: refusExplicite ? "creation_refusee" : "creation_incertaine",
      date: deps.maintenant(),
    });
    throw error;
  }
};

/**
 * Avant un règlement en espèces : ferme les pages de paiement en ligne encore ouvertes pour ces échéances,
 * pour qu'un paiement en ligne tardif ne s'ajoute pas aux espèces.
 * Lève une erreur 409 si l'une d'elles a peut-être déjà été payée.
 */
export const fermerPaiementsEnLigneEnAttente = async (
  echeanceIds: string[],
  deps: DependancesPaiementEnLigne = dependancesParDefaut(),
): Promise<void> => {
  const enAttente = await deps.repository.listerEnAttentePourEcheances(deps.gateway.providerName, echeanceIds);
  for (const transaction of enAttente) {
    await libererTransactionEnAttente(transaction, deps, "remplace_par_especes");
  }
};
