import { StatusCodes } from "http-status-codes";
import { AppError } from "../utils/AppError.js";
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

  await deps.repository.cloturerSiEnAttente(enAttente.id, { statut: "ANNULE", motif: "session_remplacee", date: maintenant });
};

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

  const enAttente = await deps.repository.trouverEnAttente({ ...demande.critere, provider });
  if (enAttente) {
    const checkoutUrl = peutReutiliser(enAttente, demande, deps.maintenant());
    if (checkoutUrl) return { transactionId: enAttente.id, checkoutUrl, reutilisee: true };
    await libererTransactionEnAttente(enAttente, deps);
  }

  const transaction = await deps.repository.creer({ ...demande.transaction, provider });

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
