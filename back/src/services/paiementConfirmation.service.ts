import { getPaymentGateway, type PaymentEvent, type PaymentGateway, type PaymentVerification } from "./payment/index.js";
import {
  paiementRepository,
  type AnomaliePaiement,
  type PaiementRepository,
  type PaiementTransactionScope,
  type StatutPaiement,
  type TransactionPaiement,
} from "../repositories/paiement.repository.js";
import { emitBadgeUpdate, emitBailUpdated, emitTransactionStatus } from "./socket.service.js";
import { MAX_PLACES_MISE_EN_AVANT } from "../types/premium.types.js";
import { signalerAlerte, signalerErreur } from "../utils/monitoring.js";
import { genererQuittanceInterne } from "./quittance.service.js";
import { envoyerVersement } from "./versementLoyer.service.js";

/**
 * Confirmation des paiements en ligne, par webhook ou par réconciliation périodique.
 * Le webhook ne fait que signaler : seule la vérification auprès du fournisseur fait foi.
 * Le traitement est idempotent : un même paiement signalé plusieurs fois ne livre qu'une fois.
 */

/** Statuts depuis lesquels un paiement vérifié est crédité. ECHEC et ANNULE couvrent un nouvel essai
 *  réussi après un échec, et une session dont la création était incertaine. */
const STATUTS_CREDITABLES: StatutPaiement[] = ["EN_ATTENTE", "ECHEC", "ANNULE"];
const TYPES_MISE_EN_AVANT = new Set(["PAIEMENT_PREMIUM", "PAIEMENT_PROMOTION", "MISE_EN_AVANT"]);
const VERROU_PLACES_MISE_EN_AVANT = "mise-en-avant:places";
const MS_PAR_JOUR = 24 * 60 * 60 * 1000;
const TYPE_MESSAGE_LOYER = "PAIEMENT_LOYER_EN_LIGNE";
const TYPE_MESSAGE_ANOMALIE = "PAIEMENT_EN_LIGNE_ANOMALIE";
const MS_PAR_MINUTE = 60 * 1000;
/** Fenêtre de recherche d'une session payée quand le webhook ne dit pas à quelle transaction il se rapporte. */
const FENETRE_RAPPROCHEMENT_MS = 48 * 60 * MS_PAR_MINUTE;
const LIMITE_CANDIDATS_RAPPROCHEMENT = 50;
/** Délai laissé au webhook avant que la réconciliation n'interroge le fournisseur. */
const DELAI_AVANT_RECONCILIATION_MS = 2 * MS_PAR_MINUTE;
/** Une session encore ouverte au-delà est fermée par la réconciliation. */
export const DUREE_VIE_TRANSACTION_EN_ATTENTE_MS = 24 * 60 * MS_PAR_MINUTE;
const TAILLE_LOT_RECONCILIATION = 100;

export type CodeAnomaliePaiement =
  | "DEVISE_INCOHERENTE"
  | "MONTANT_INCOHERENT"
  | "MONTANT_NON_VERIFIABLE"
  | "ECHEANCE_DEJA_SOLDEE"
  | "METADONNEES_INVALIDES"
  | "ANNONCE_INTROUVABLE"
  | "AUCUNE_PLACE_DISPONIBLE";

export type StatutNotifie = "CONFIRME" | "ECHEC";

export interface DependancesConfirmationPaiement {
  gateway: PaymentGateway;
  repository: PaiementRepository;
  maintenant: () => Date;
  notifierStatut: (transaction: TransactionPaiement, statut: StatutNotifie) => void;
  /** Génère la quittance d'une échéance soldée (hors transaction base : la génération peut être longue). */
  genererQuittance: (echeanceId: string) => Promise<void>;
  /** Lance tout de suite le versement au propriétaire ; la tâche planifiée le reprend s'il échoue. */
  declencherVersement: (versementId: string) => Promise<void>;
}

/** Erreur transitoire : le webhook doit répondre non-2xx pour que le fournisseur le renvoie plus tard. */
export class PaiementNonFinaliseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaiementNonFinaliseError";
  }
}

const notifierParDefaut = (transaction: TransactionPaiement, statut: StatutNotifie): void => {
  emitTransactionStatus({
    transactionId: transaction.id,
    proprietaireId: transaction.proprietaireId,
    statut,
    montant: transaction.montant,
    type: transaction.type,
    ...(transaction.bienId ? { bienId: transaction.bienId } : {}),
    updatedAt: new Date().toISOString(),
  });
  emitBadgeUpdate(transaction.proprietaireId).catch(() => undefined);
  // Un loyer confirmé change l'échéancier : le propriétaire et le locataire rafraîchissent leur vue.
  if (statut === "CONFIRME" && transaction.type === "PAIEMENT_LOYER" && transaction.bienId) {
    emitBailUpdated(transaction.proprietaireId, transaction.bienId, transaction.locataireId);
  }
};

const dependancesParDefaut = (): DependancesConfirmationPaiement => ({
  gateway: getPaymentGateway(),
  repository: paiementRepository,
  maintenant: () => new Date(),
  notifierStatut: notifierParDefaut,
  genererQuittance: genererQuittanceInterne,
  declencherVersement: async (versementId) => {
    await envoyerVersement(versementId);
  },
});

const journaliser = (niveau: "warn" | "error", evenement: string, contexte: Record<string, unknown>): void => {
  console[niveau](JSON.stringify({ evenement, ...contexte }));
};

/** Une anomalie demande une action humaine (remboursement, activation) : elle est remontée à Sentry. */
const alerterAnomalie = (transactionId: string, anomalie: AnomaliePaiement): void => {
  signalerAlerte(`Anomalie de paiement : ${anomalie.code}`, "paiement.anomalie", { transactionId, code: anomalie.code });
};

const creerAnomalie = (code: CodeAnomaliePaiement, detail: string, date: Date): AnomaliePaiement => ({
  code,
  detail,
  date: date.toISOString(),
});

/** Convertit une chaîne décimale ("2500.00") en centimes, ou null si le format est invalide. */
export const versCentimes = (decimal: string | null): number | null => {
  if (!decimal || !/^\d+(?:\.\d{1,2})?$/.test(decimal)) return null;
  const [entier = "0", fraction = ""] = decimal.split(".");
  return Number(entier) * 100 + Number(fraction.padEnd(2, "0"));
};

/**
 * Vérifie que le paiement porte sur le montant demandé, hors frais.
 * Le montant demandé ne dépend pas du mode de frais, que le fournisseur peut appliquer
 * différemment de celui envoyé à la création (configuration du compte marchand).
 */
export const controlerMontant = (
  transaction: Pick<TransactionPaiement, "montant" | "devise">,
  verification: PaymentVerification,
): { code: CodeAnomaliePaiement; detail: string } | null => {
  if (verification.currency !== transaction.devise) {
    return { code: "DEVISE_INCOHERENTE", detail: `Devise attendue ${transaction.devise}, reçue ${verification.currency ?? "absente"}.` };
  }
  const attendu = Math.round(transaction.montant * 100);
  const demande = versCentimes(verification.requestedAmount);
  if (demande === null) {
    return { code: "MONTANT_NON_VERIFIABLE", detail: "Montant demandé absent ou invalide dans la vérification." };
  }
  if (demande < attendu) {
    return { code: "MONTANT_INCOHERENT", detail: `Montant attendu ${attendu / 100}, payé ${demande / 100}.` };
  }
  return null;
};

/**
 * Retrouve la transaction d'un paiement. Le webhook ne donne que l'identifiant du paiement :
 * à défaut de lien déjà connu, on interroge les sessions récentes jusqu'à trouver celle qui l'a reçu.
 */
const trouverTransactionDuPaiement = async (paymentId: string, deps: DependancesConfirmationPaiement): Promise<TransactionPaiement | null> => {
  const provider = deps.gateway.providerName;
  const dejaLiee = await deps.repository.trouverParPaiementFournisseur(provider, paymentId);
  if (dejaLiee) return dejaLiee;

  const depuis = new Date(deps.maintenant().getTime() - FENETRE_RAPPROCHEMENT_MS);
  const candidates = await deps.repository.listerCandidatsRapprochement(provider, depuis, LIMITE_CANDIDATS_RAPPROCHEMENT);
  for (const candidate of candidates) {
    const sessionId = lireSession(candidate);
    if (!sessionId) continue;
    const statut = await deps.gateway.getCheckoutSessionStatus(sessionId);
    if (statut.paymentId !== paymentId) continue;
    await deps.repository.lierPaiement(candidate.id, paymentId);
    return candidate;
  }
  return null;
};

const lireSession = (transaction: TransactionPaiement): string | null => {
  const sessionId = transaction.metadata.checkout_session_id;
  return typeof sessionId === "string" && sessionId.length > 0 ? sessionId : null;
};

/** Échéances couvertes par un paiement de loyer : plusieurs mois peuvent être réglés en une fois. */
const lireEcheancesPayees = (transaction: TransactionPaiement): string[] => {
  const ids = transaction.metadata.echeance_ids;
  if (Array.isArray(ids) && ids.length > 0 && ids.every((id) => typeof id === "string")) return ids as string[];
  return transaction.echeanceId ? [transaction.echeanceId] : [];
};

const accorderMois = (nombre: number) => (nombre > 1 ? `${nombre} échéances` : "l'échéance");

const appliquerLoyer = async (
  scope: PaiementTransactionScope,
  transaction: TransactionPaiement,
  paymentId: string,
  provider: string,
  maintenant: Date,
): Promise<{ anomalie: AnomaliePaiement | null; echeancesSoldees: string[]; versementId: string | null }> => {
  const echeanceIds = lireEcheancesPayees(transaction);
  if (echeanceIds.length === 0) {
    return { anomalie: creerAnomalie("METADONNEES_INVALIDES", "Paiement de loyer sans échéance associée.", maintenant), echeancesSoldees: [], versementId: null };
  }

  const echeancesSoldees: string[] = [];
  for (const echeanceId of echeanceIds) {
    if (await scope.marquerEcheancePayeeEnLigne({ echeanceId, paymentId, modePaiement: provider, date: maintenant })) echeancesSoldees.push(echeanceId);
  }
  const misesAJour = echeancesSoldees.length;
  const dejaReglees = echeanceIds.length - misesAJour;

  // Seek encaisse le loyer puis le reverse : seules les échéances soldées par ce paiement sont dues au propriétaire.
  let versementId: string | null = null;
  if (misesAJour > 0) {
    const versement = await scope.creerVersementLoyer({
      transactionId: transaction.id,
      proprietaireId: transaction.proprietaireId,
      bailId: transaction.bailId,
      bienId: transaction.bienId,
      echeanceIds: echeancesSoldees,
      devise: transaction.devise,
    });
    versementId = versement?.id ?? null;
    await scope.creerMessageProprietaire({
      proprietaireId: transaction.proprietaireId,
      bailId: transaction.bailId,
      bienId: transaction.bienId,
      titre: "Loyer payé en ligne",
      corps: `Votre locataire a payé en ligne ${misesAJour > 1 ? `${misesAJour} loyers` : "son loyer"}. Le paiement a été vérifié par ${provider} : ${misesAJour > 1 ? "les échéances sont soldées" : "l'échéance est soldée"}. Seek vous verse ce montant sur votre numéro Mobile Money de réception des loyers.`,
      type: TYPE_MESSAGE_LOYER,
    });
    if (transaction.locataireId) {
      await scope.creerMessageLocataire({
        locataireId: transaction.locataireId,
        bailId: transaction.bailId,
        bienId: transaction.bienId,
        titre: "Paiement reçu",
        corps: `${provider} a confirmé votre paiement pour ${accorderMois(misesAJour)}. ${misesAJour > 1 ? "Vos quittances sont disponibles" : "Votre quittance est disponible"} dans Mes paiements.`,
        type: TYPE_MESSAGE_LOYER,
      });
    }
  }
  if (dejaReglees === 0) return { anomalie: null, echeancesSoldees, versementId };

  const anomalie = creerAnomalie(
    "ECHEANCE_DEJA_SOLDEE",
    `Paiement en ligne reçu pour ${dejaReglees} échéance(s) sur ${echeanceIds.length} déjà soldée(s), annulée(s), ou réglée(s) en attente de confirmation.`,
    maintenant,
  );
  await scope.creerMessageProprietaire({
    proprietaireId: transaction.proprietaireId,
    bailId: transaction.bailId,
    bienId: transaction.bienId,
    titre: "Paiement en double pour une échéance",
    corps: `Votre locataire a payé en ligne ${accorderMois(dejaReglees)} déjà réglée(s) ou déclarée(s) (référence ${paymentId}). Ce paiement en double ne vous est pas versé : l'équipe Seek s'occupe de le rembourser au locataire.`,
    type: TYPE_MESSAGE_ANOMALIE,
  });
  if (transaction.locataireId) {
    await scope.creerMessageLocataire({
      locataireId: transaction.locataireId,
      bailId: transaction.bailId,
      bienId: transaction.bienId,
      titre: "Paiement en double pour une échéance",
      corps: `Votre paiement en ligne (référence ${paymentId}) couvre ${accorderMois(dejaReglees)} déjà réglée(s) ou déclarée(s). L'équipe Seek a été prévenue et s'occupe du remboursement.`,
      type: TYPE_MESSAGE_ANOMALIE,
    });
  }
  return { anomalie, echeancesSoldees, versementId };
};

const lireFormule = (metadata: Record<string, unknown>) => {
  const formuleId = typeof metadata.formule_id === "string" ? metadata.formule_id : null;
  const formuleNom = typeof metadata.formule_nom === "string" ? metadata.formule_nom : null;
  const dureeJours = Number(metadata.duree_jours);
  if (!formuleId || !formuleNom || !Number.isInteger(dureeJours) || dureeJours <= 0) return null;
  return { formuleId, formuleNom, dureeJours };
};

const appliquerMiseEnAvant = async (
  scope: PaiementTransactionScope,
  transaction: TransactionPaiement,
  paymentId: string,
  provider: string,
  maintenant: Date,
): Promise<AnomaliePaiement | null> => {
  const formule = lireFormule(transaction.metadata);
  if (!formule || !transaction.bienId) {
    return creerAnomalie("METADONNEES_INVALIDES", "Formule ou annonce absente de la transaction.", maintenant);
  }

  const bien = await scope.trouverBienPourMiseEnAvant(transaction.bienId, transaction.proprietaireId);
  if (!bien) return creerAnomalie("ANNONCE_INTROUVABLE", "Annonce supprimée ou transférée depuis le paiement.", maintenant);

  const promotionEnCours = bien.estMisEnAvant && bien.dateFinPromotion !== null && bien.dateFinPromotion > maintenant;
  if (!promotionEnCours) {
    const placesUtilisees = await scope.compterMisesEnAvantActives({ exclureBienId: bien.id, date: maintenant });
    if (placesUtilisees >= MAX_PLACES_MISE_EN_AVANT) {
      return creerAnomalie("AUCUNE_PLACE_DISPONIBLE", "Toutes les places de mise en avant ont été prises pendant le paiement.", maintenant);
    }
  }

  const dateDebut = promotionEnCours && bien.dateFinPromotion ? bien.dateFinPromotion : maintenant;
  await scope.activerMiseEnAvant({
    bienId: bien.id,
    proprietaireId: transaction.proprietaireId,
    transactionId: transaction.id,
    formuleId: formule.formuleId,
    formuleNom: formule.formuleNom,
    dureeJours: formule.dureeJours,
    montant: transaction.montant,
    dateDebut,
    dateFin: new Date(dateDebut.getTime() + formule.dureeJours * MS_PAR_JOUR),
    dateDebutPromotion: promotionEnCours ? null : maintenant,
    modePaiement: provider,
    reference: paymentId,
  });
  return null;
};

const lirePlan = (metadata: Record<string, unknown>) => {
  const planId = typeof metadata.plan_id === "string" ? metadata.plan_id : null;
  const planNom = typeof metadata.plan_nom === "string" ? metadata.plan_nom : null;
  const dureeJours = Number(metadata.duree_jours);
  const quotaAnnonces = Number(metadata.quota_annonces);
  if (!planId || !planNom || !Number.isInteger(dureeJours) || dureeJours <= 0 || !Number.isInteger(quotaAnnonces) || quotaAnnonces <= 0) {
    return null;
  }
  return { planId, planNom, dureeJours, quotaAnnonces };
};

/**
 * Active l'abonnement payé. Le même plan acheté pendant qu'il court le prolonge ; un autre plan
 * démarre tout de suite (le quota retenu est alors le plus élevé des abonnements en cours).
 */
const appliquerAbonnement = async (
  scope: PaiementTransactionScope,
  transaction: TransactionPaiement,
  maintenant: Date,
): Promise<AnomaliePaiement | null> => {
  const plan = lirePlan(transaction.metadata);
  if (!plan) return creerAnomalie("METADONNEES_INVALIDES", "Plan d'abonnement absent de la transaction.", maintenant);

  const finEnCours = await scope.finAbonnementEnCours({ proprietaireId: transaction.proprietaireId, planId: plan.planId, date: maintenant });
  const dateDebut = finEnCours ?? maintenant;
  const dateFin = new Date(dateDebut.getTime() + plan.dureeJours * MS_PAR_JOUR);
  await scope.activerAbonnement({
    proprietaireId: transaction.proprietaireId,
    transactionId: transaction.id,
    planId: plan.planId,
    planNom: plan.planNom,
    quotaAnnonces: plan.quotaAnnonces,
    prix: transaction.montant,
    dateDebut,
    dateFin,
  });
  await scope.creerMessageProprietaire({
    proprietaireId: transaction.proprietaireId,
    bailId: null,
    bienId: null,
    titre: "Abonnement activé",
    corps: `Votre abonnement ${plan.planNom} est actif jusqu'au ${dateFin.toLocaleDateString("fr-FR")} : vous pouvez publier jusqu'à ${plan.quotaAnnonces} annonces.`,
    type: "ABONNEMENT",
  });
  return null;
};

const prevenirActivationImpossible = async (scope: PaiementTransactionScope, transaction: TransactionPaiement, paymentId: string) => {
  await scope.creerMessageProprietaire({
    proprietaireId: transaction.proprietaireId,
    bailId: transaction.bailId,
    bienId: transaction.bienId,
    titre: "Mise en avant payée mais non activée",
    corps: `Votre paiement (référence ${paymentId}) a bien été reçu, mais la mise en avant n'a pas pu être activée. Contactez le support SEEK pour l'activation ou le remboursement.`,
    type: TYPE_MESSAGE_ANOMALIE,
  });
};

const appliquerPaiementConfirme = async (
  transaction: TransactionPaiement,
  paymentId: string,
  verification: PaymentVerification,
  deps: DependancesConfirmationPaiement,
): Promise<{ confirme: boolean; anomalie: AnomaliePaiement | null; echeancesSoldees: string[]; versementId: string | null }> => {
  const provider = deps.gateway.providerName;
  const estMiseEnAvant = TYPES_MISE_EN_AVANT.has(transaction.type);

  return deps.repository.executerEnTransaction(async (scope) => {
    const maintenant = deps.maintenant();
    const confirme = await scope.reclamerConfirmation({
      id: transaction.id,
      statutsAcceptes: STATUTS_CREDITABLES,
      paymentId,
      reference: `${provider.toUpperCase()}-${paymentId}`,
      date: maintenant,
      metadataAjoutees: {
        paiement_devise: verification.currency,
        paiement_montant_net: verification.netAmount,
        paiement_montant_debite: verification.chargedAmount,
      },
    });
    if (!confirme) return { confirme: false, anomalie: null, echeancesSoldees: [], versementId: null };

    let anomalie: AnomaliePaiement | null = null;
    let echeancesSoldees: string[] = [];
    let versementId: string | null = null;
    if (transaction.type === "PAIEMENT_LOYER") {
      ({ anomalie, echeancesSoldees, versementId } = await appliquerLoyer(scope, transaction, paymentId, provider, maintenant));
    } else if (estMiseEnAvant) {
      anomalie = await appliquerMiseEnAvant(scope, transaction, paymentId, provider, maintenant);
      if (anomalie) await prevenirActivationImpossible(scope, transaction, paymentId);
    } else if (transaction.type === "ABONNEMENT") {
      anomalie = await appliquerAbonnement(scope, transaction, maintenant);
    }
    if (anomalie) await scope.signalerAnomalie(transaction.id, anomalie);
    return { confirme: true, anomalie, echeancesSoldees, versementId };
  }, estMiseEnAvant ? VERROU_PLACES_MISE_EN_AVANT : undefined);
};

const enregistrerAnomalie = async (transactionId: string, anomalie: AnomaliePaiement, deps: DependancesConfirmationPaiement) => {
  await deps.repository.signalerAnomalie(transactionId, anomalie);
  alerterAnomalie(transactionId, anomalie);
};

/**
 * Vérifie le paiement auprès du fournisseur puis l'applique. Retourne true si ce traitement l'a confirmé.
 * Lève PaiementNonFinaliseError si le résultat n'est pas encore final.
 */
const confirmerPaiement = async (transaction: TransactionPaiement, paymentId: string, deps: DependancesConfirmationPaiement): Promise<boolean> => {
  if (!STATUTS_CREDITABLES.includes(transaction.statut)) return false;

  const verification = await deps.gateway.verifyPayment(paymentId);
  if (verification.status === "FAILED") {
    const cloturee = await deps.repository.cloturerSiEnAttente(transaction.id, { statut: "ECHEC", motif: "refus_fournisseur", paymentId, date: deps.maintenant() });
    if (cloturee) deps.notifierStatut(transaction, "ECHEC");
    return false;
  }
  if (verification.status !== "SUCCESS") {
    throw new PaiementNonFinaliseError(`Paiement ${paymentId} pas encore final (${verification.status}).`);
  }

  const ecartMontant = controlerMontant(transaction, verification);
  if (ecartMontant) {
    await enregistrerAnomalie(transaction.id, creerAnomalie(ecartMontant.code, `${ecartMontant.detail} Paiement ${paymentId}.`, deps.maintenant()), deps);
    return false;
  }

  const resultat = await appliquerPaiementConfirme(transaction, paymentId, verification, deps);
  if (!resultat.confirme) return false;
  deps.notifierStatut(transaction, "CONFIRME");
  if (resultat.anomalie) alerterAnomalie(transaction.id, resultat.anomalie);
  // Après la transaction base : une quittance qui échoue ne doit pas annuler le paiement, elle reste regénérable.
  for (const echeanceId of resultat.echeancesSoldees) {
    await deps.genererQuittance(echeanceId).catch((error: unknown) => signalerErreur(error, "paiement.quittance_echec", { echeanceId }));
  }
  // Après la transaction base : un envoi qui échoue ne remet pas en cause le loyer, la tâche planifiée le relance.
  if (resultat.versementId) {
    const versementId = resultat.versementId;
    await deps.declencherVersement(versementId).catch((error: unknown) => signalerErreur(error, "versement.declenchement_echec", { versementId }));
  }
  return true;
};

/**
 * Un essai refusé (push non validé, solde insuffisant) ne ferme pas la session chez le fournisseur :
 * le payeur peut réessayer sur la même page. On ne clôt la transaction que si la session est terminée.
 */
const traiterTentativeEchouee = async (transaction: TransactionPaiement, paymentId: string, deps: DependancesConfirmationPaiement) => {
  const sessionId = lireSession(transaction);
  const statut = sessionId ? await deps.gateway.getCheckoutSessionStatus(sessionId) : null;

  if (statut?.state === "PENDING") {
    if (transaction.statut === "EN_ATTENTE") await deps.repository.noterTentativeEchouee(transaction.id, { paymentId, date: deps.maintenant() });
    return;
  }
  // La session a pu être payée par un autre essai entre-temps.
  if (statut?.state === "PAID" && statut.paymentId) {
    await deps.repository.lierPaiement(transaction.id, statut.paymentId);
    await confirmerPaiement(transaction, statut.paymentId, deps);
    return;
  }
  const cloturee = await deps.repository.cloturerSiEnAttente(transaction.id, {
    statut: "ECHEC",
    motif: "refus_fournisseur",
    paymentId,
    date: deps.maintenant(),
  });
  if (cloturee) deps.notifierStatut(transaction, "ECHEC");
};

export const traiterEvenementPaiement = async (
  event: PaymentEvent,
  deps: DependancesConfirmationPaiement = dependancesParDefaut(),
): Promise<void> => {
  if (event.type === "IGNORED") return;
  if (!event.paymentId) {
    journaliser("warn", "paiement.webhook_sans_identifiant", { type: event.type });
    return;
  }

  const transaction = await trouverTransactionDuPaiement(event.paymentId, deps);
  if (!transaction) {
    journaliser("warn", "paiement.webhook_transaction_inconnue", { type: event.type, paymentId: event.paymentId });
    // Un succès non rattaché est renvoyé plus tard par le fournisseur ; la réconciliation le rattrape aussi.
    if (event.type === "PAYMENT_SUCCEEDED") throw new PaiementNonFinaliseError(`Paiement ${event.paymentId} non rattaché.`);
    return;
  }

  if (event.type === "PAYMENT_FAILED") {
    await traiterTentativeEchouee(transaction, event.paymentId, deps);
    return;
  }

  await confirmerPaiement(transaction, event.paymentId, deps);
};

export interface BilanReconciliation {
  confirmees: number;
  annulees: number;
  erreurs: number;
}

const reconcilierTransaction = async (
  transaction: TransactionPaiement,
  deps: DependancesConfirmationPaiement,
  bilan: BilanReconciliation,
): Promise<void> => {
  const maintenant = deps.maintenant();
  const perimee = maintenant.getTime() - transaction.dateInitiation.getTime() > DUREE_VIE_TRANSACTION_EN_ATTENTE_MS;
  const annuler = async (motif: string) => {
    if (await deps.repository.cloturerSiEnAttente(transaction.id, { statut: "ANNULE", motif, date: maintenant })) bilan.annulees += 1;
  };

  const sessionId = lireSession(transaction);
  if (!sessionId) {
    if (perimee) await annuler("session_absente");
    return;
  }

  const statut = await deps.gateway.getCheckoutSessionStatus(sessionId);
  if (statut.state === "PAID" && statut.paymentId) {
    await deps.repository.lierPaiement(transaction.id, statut.paymentId);
    if (await confirmerPaiement(transaction, statut.paymentId, deps)) bilan.confirmees += 1;
    return;
  }
  if (statut.state === "EXPIRED" || statut.state === "CANCELLED") {
    await annuler("session_expiree");
    return;
  }
  // REFUSED : un paiement est peut-être en cours, on réessaiera au prochain passage.
  if (perimee && (await deps.gateway.cancelCheckoutSession(sessionId)) === "CLOSED") await annuler("session_expiree");
};

/**
 * Tâche planifiée : rattrape les webhooks perdus et ferme les sessions expirées.
 * Les sessions payées sont confirmées, les sessions expirées ou annulées libèrent leur transaction.
 */
export const reconcilierSessionsEnAttente = async (
  deps: DependancesConfirmationPaiement = dependancesParDefaut(),
): Promise<BilanReconciliation> => {
  const bilan: BilanReconciliation = { confirmees: 0, annulees: 0, erreurs: 0 };
  if (!deps.gateway.isConfigured()) return bilan;

  const limite = new Date(deps.maintenant().getTime() - DELAI_AVANT_RECONCILIATION_MS);
  const enAttente = await deps.repository.listerEnAttenteInitieesAvant(deps.gateway.providerName, limite, TAILLE_LOT_RECONCILIATION);
  for (const transaction of enAttente) {
    try {
      await reconcilierTransaction(transaction, deps, bilan);
    } catch (error) {
      bilan.erreurs += 1;
      if (!(error instanceof PaiementNonFinaliseError)) signalerErreur(error, "paiement.reconciliation_echec", { transactionId: transaction.id });
    }
  }
  return bilan;
};
