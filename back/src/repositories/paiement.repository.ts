import { prisma } from "../config/database.js";
import type { Prisma } from "../generated/prisma/client.js";

/**
 * Persistance des paiements en ligne (transactions, effets sur les échéances et les mises en avant).
 * Aucune règle métier ici : le service décide, le repository écrit.
 */

export type StatutPaiement = "EN_ATTENTE" | "CONFIRME" | "ECHEC" | "ANNULE" | "REMBOURSE";
export type TypePaiementEnLigne = "PAIEMENT_LOYER" | "PAIEMENT_PREMIUM" | "PAIEMENT_PROMOTION" | "MISE_EN_AVANT" | "ABONNEMENT";
type Metadata = Record<string, unknown>;

export interface TransactionPaiement {
  id: string;
  proprietaireId: string;
  locataireId: string | null;
  bienId: string | null;
  bailId: string | null;
  echeanceId: string | null;
  type: string;
  statut: StatutPaiement;
  montant: number;
  devise: string;
  provider: string | null;
  dateInitiation: Date;
  metadata: Metadata;
}

export interface AnomaliePaiement {
  code: string;
  detail: string;
  date: string;
}

export interface CritereTransactionEnAttente {
  provider: string;
  types: TypePaiementEnLigne[];
  echeanceId?: string;
  locataireId?: string;
  bienId?: string;
  proprietaireId?: string;
}

export interface NouvelleTransactionPaiement {
  proprietaireId: string;
  type: TypePaiementEnLigne;
  montant: number;
  devise: string;
  provider: string;
  bienId?: string | null;
  bailId?: string | null;
  echeanceId?: string | null;
  locataireId?: string | null;
  dateEcheance?: Date | null;
  note?: string | null;
  metadata: Metadata;
}

export interface MessageInterneProprietaire {
  proprietaireId: string;
  bailId: string | null;
  bienId: string | null;
  titre: string;
  corps: string;
  type: string;
}

export interface MessageInterneLocataire {
  locataireId: string;
  bailId: string | null;
  bienId: string | null;
  titre: string;
  corps: string;
  type: string;
}

export interface BienMiseEnAvant {
  id: string;
  estMisEnAvant: boolean;
  dateFinPromotion: Date | null;
}

export interface ActivationMiseEnAvant {
  bienId: string;
  proprietaireId: string;
  transactionId: string;
  formuleId: string;
  formuleNom: string;
  dureeJours: number;
  montant: number;
  dateDebut: Date;
  dateFin: Date;
  /** null : la mise en avant prolonge une promotion en cours, la date de début reste inchangée. */
  dateDebutPromotion: Date | null;
  modePaiement: string;
  reference: string;
}

export interface ActivationAbonnement {
  proprietaireId: string;
  transactionId: string;
  planId: string;
  planNom: string;
  quotaAnnonces: number;
  prix: number;
  dateDebut: Date;
  dateFin: Date;
}

export interface NouveauVersementLoyer {
  transactionId: string;
  proprietaireId: string;
  bailId: string | null;
  bienId: string | null;
  echeanceIds: string[];
  devise: string;
}

export interface ConfirmationPaiement {
  id: string;
  statutsAcceptes: StatutPaiement[];
  paymentId: string;
  reference: string;
  date: Date;
  metadataAjoutees: Metadata;
}

/** Opérations disponibles à l'intérieur d'une transaction base de données. */
export interface PaiementTransactionScope {
  /** Passe la transaction en CONFIRME si son statut est accepté. Retourne false si un autre traitement l'a déjà fait. */
  reclamerConfirmation(confirmation: ConfirmationPaiement): Promise<boolean>;
  /**
   * Solde l'échéance (PAYE) : le paiement a été vérifié auprès du prestataire, aucune confirmation n'est attendue.
   * Retourne false si l'échéance est déjà soldée, annulée, ou réglée en attente de confirmation.
   */
  marquerEcheancePayeeEnLigne(params: { echeanceId: string; paymentId: string; modePaiement: string; date: Date }): Promise<boolean>;
  creerMessageProprietaire(message: MessageInterneProprietaire): Promise<void>;
  creerMessageLocataire(message: MessageInterneLocataire): Promise<void>;
  trouverBienPourMiseEnAvant(bienId: string, proprietaireId: string): Promise<BienMiseEnAvant | null>;
  compterMisesEnAvantActives(params: { exclureBienId: string; date: Date }): Promise<number>;
  activerMiseEnAvant(activation: ActivationMiseEnAvant): Promise<void>;
  /** Fin du dernier abonnement de ce plan encore en cours à cette date, pour prolonger plutôt que superposer. */
  finAbonnementEnCours(params: { proprietaireId: string; planId: string; date: Date }): Promise<Date | null>;
  activerAbonnement(activation: ActivationAbonnement): Promise<void>;
  /**
   * Prépare le versement au propriétaire du montant exact des échéances soldées par ce paiement.
   * Un seul versement par paiement : retourne null s'il existe déjà.
   */
  creerVersementLoyer(versement: NouveauVersementLoyer): Promise<{ id: string; montant: number } | null>;
  signalerAnomalie(id: string, anomalie: AnomaliePaiement): Promise<void>;
}

export interface PaiementRepository {
  trouverParId(id: string): Promise<TransactionPaiement | null>;
  /** Transaction déjà rattachée à ce paiement du fournisseur (confirmée ou liée lors d'un rapprochement). */
  trouverParPaiementFournisseur(provider: string, paymentId: string): Promise<TransactionPaiement | null>;
  /** Transactions EN_ATTENTE ou ECHEC avec une session ouverte depuis date, candidates au rapprochement d'un paiement. */
  listerCandidatsRapprochement(provider: string, depuis: Date, limite: number): Promise<TransactionPaiement[]>;
  lierPaiement(id: string, paymentId: string): Promise<void>;
  /**
   * Sous verrou (clé de l'intention), retourne la transaction EN_ATTENTE de l'intention si elle existe,
   * sinon en crée une. Deux demandes simultanées pour la même intention ne créent jamais deux transactions.
   */
  reserverIntention(
    verrou: string,
    critere: CritereTransactionEnAttente,
    nouvelle: NouvelleTransactionPaiement,
  ): Promise<{ existante: TransactionPaiement } | { creee: TransactionPaiement }>;
  listerEnAttenteInitieesAvant(provider: string, date: Date, limite: number): Promise<TransactionPaiement[]>;
  listerEnAttentePourEcheances(provider: string, echeanceIds: string[]): Promise<TransactionPaiement[]>;
  /** Garde la trace d'une tentative refusée sans clore la transaction : la session reste payable. */
  noterTentativeEchouee(id: string, tentative: { paymentId: string; date: Date }): Promise<void>;
  enregistrerSession(id: string, session: { sessionId: string; checkoutUrl: string }): Promise<void>;
  /** Passe en ECHEC ou ANNULE uniquement depuis EN_ATTENTE. Retourne false si le statut avait déjà changé. */
  cloturerSiEnAttente(id: string, cloture: { statut: "ECHEC" | "ANNULE"; motif: string; paymentId?: string | null; date: Date }): Promise<boolean>;
  /** Enregistre une anomalie. Si la transaction est encore EN_ATTENTE, elle passe en ANNULE pour libérer un nouveau paiement. */
  signalerAnomalie(id: string, anomalie: AnomaliePaiement): Promise<void>;
  /** Exécute fn dans une transaction base. verrou sérialise les traitements concurrents qui partagent la même clé. */
  executerEnTransaction<T>(fn: (scope: PaiementTransactionScope) => Promise<T>, verrou?: string): Promise<T>;
}

const transactionSelect = {
  id: true,
  proprietaireId: true,
  locataireId: true,
  bienId: true,
  bailId: true,
  echeanceId: true,
  type: true,
  statut: true,
  montant: true,
  devise: true,
  provider: true,
  dateInitiation: true,
  metadata: true,
} satisfies Prisma.TransactionSelect;

type TransactionRow = Prisma.TransactionGetPayload<{ select: typeof transactionSelect }>;

const asMetadata = (value: unknown): Metadata =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? { ...(value as Metadata) } : {};

const toTransactionPaiement = (row: TransactionRow): TransactionPaiement => ({ ...row, metadata: asMetadata(row.metadata) });

const toJson = (metadata: Metadata): Prisma.InputJsonValue => metadata as Prisma.InputJsonValue;

const ajouterMetadata = async (client: Prisma.TransactionClient, id: string, ajout: Metadata, data: Prisma.TransactionUpdateInput = {}) => {
  const actuelle = await client.transaction.findUnique({ where: { id }, select: { metadata: true } });
  if (!actuelle) return;
  await client.transaction.update({ where: { id }, data: { ...data, metadata: toJson({ ...asMetadata(actuelle.metadata), ...ajout }) } });
};

const creerScope = (tx: Prisma.TransactionClient): PaiementTransactionScope => ({
  async reclamerConfirmation(confirmation) {
    const actuelle = await tx.transaction.findUnique({ where: { id: confirmation.id }, select: { metadata: true } });
    if (!actuelle) return false;
    const claimed = await tx.transaction.updateMany({
      where: { id: confirmation.id, statut: { in: confirmation.statutsAcceptes } },
      data: {
        statut: "CONFIRME",
        transactionId: confirmation.paymentId,
        reference: confirmation.reference,
        dateConfirmation: confirmation.date,
        metadata: toJson({ ...asMetadata(actuelle.metadata), ...confirmation.metadataAjoutees }),
      },
    });
    return claimed.count === 1;
  },

  async marquerEcheancePayeeEnLigne({ echeanceId, paymentId, modePaiement, date }) {
    const updated = await tx.echeancierLoyer.updateMany({
      // EN_ATTENTE_CONFIRMATION : déjà payée en ligne ou déclarée en espèces. Un nouveau paiement serait un doublon.
      where: { id: echeanceId, statut: { notIn: ["PAYE", "ANNULE", "EN_ATTENTE_CONFIRMATION"] } },
      data: {
        statut: "PAYE",
        datePaiement: date,
        modePaiement,
        reference: paymentId,
        sourceEnregistrement: "SASPAY",
        confirmeParProprietaire: false,
        dateConfirmation: date,
      },
    });
    return updated.count === 1;
  },

  async creerMessageProprietaire(message) {
    await tx.messageInterne.create({ data: message });
  },

  async creerMessageLocataire(message) {
    await tx.messageInterneLocataire.create({ data: message });
  },

  async trouverBienPourMiseEnAvant(bienId, proprietaireId) {
    return tx.bien.findFirst({
      where: { id: bienId, proprietaireId },
      select: { id: true, estMisEnAvant: true, dateFinPromotion: true },
    });
  },

  async compterMisesEnAvantActives({ exclureBienId, date }) {
    return tx.bien.count({ where: { estMisEnAvant: true, dateFinPromotion: { gte: date }, id: { not: exclureBienId } } });
  },

  async activerMiseEnAvant(activation) {
    await tx.promotionHistory.create({
      data: {
        bienId: activation.bienId,
        proprietaireId: activation.proprietaireId,
        transactionId: activation.transactionId,
        formuleId: activation.formuleId,
        formuleNom: activation.formuleNom,
        dureeJours: activation.dureeJours,
        montant: activation.montant,
        dateDebut: activation.dateDebut,
        dateFin: activation.dateFin,
        modePaiement: activation.modePaiement,
        reference: activation.reference,
        statut: "ACTIVE",
      },
    });
    await tx.bien.update({
      where: { id: activation.bienId },
      data: {
        estMisEnAvant: true,
        ...(activation.dateDebutPromotion ? { dateDebutPromotion: activation.dateDebutPromotion } : {}),
        dateFinPromotion: activation.dateFin,
      },
    });
  },

  async finAbonnementEnCours({ proprietaireId, planId, date }) {
    const dernier = await tx.abonnementProprietaire.findFirst({
      where: { proprietaireId, planId, dateFin: { gt: date } },
      orderBy: { dateFin: "desc" },
      select: { dateFin: true },
    });
    return dernier?.dateFin ?? null;
  },

  async activerAbonnement(activation) {
    await tx.abonnementProprietaire.create({ data: activation });
  },

  async creerVersementLoyer(versement) {
    const existant = await tx.versementLoyer.findUnique({ where: { transactionId: versement.transactionId }, select: { id: true } });
    if (existant) return null;
    const somme = await tx.echeancierLoyer.aggregate({ where: { id: { in: versement.echeanceIds } }, _sum: { montant: true } });
    const montant = somme._sum.montant ?? 0;
    if (montant <= 0) return null;
    const cree = await tx.versementLoyer.create({ data: { ...versement, montant }, select: { id: true, montant: true } });
    return cree;
  },

  async signalerAnomalie(id, anomalie) {
    await ajouterMetadata(tx, id, { anomalie });
  },
});

export const paiementRepository: PaiementRepository = {
  async trouverParId(id) {
    const row = await prisma.transaction.findUnique({ where: { id }, select: transactionSelect });
    return row ? toTransactionPaiement(row) : null;
  },

  async trouverParPaiementFournisseur(provider, paymentId) {
    const row = await prisma.transaction.findFirst({
      where: {
        provider,
        OR: [{ transactionId: paymentId }, { metadata: { path: ["payment_id"], equals: paymentId } }],
      },
      select: transactionSelect,
    });
    return row ? toTransactionPaiement(row) : null;
  },

  async listerCandidatsRapprochement(provider, depuis, limite) {
    const rows = await prisma.transaction.findMany({
      where: { provider, statut: { in: ["EN_ATTENTE", "ECHEC"] }, dateInitiation: { gte: depuis } },
      orderBy: { dateInitiation: "desc" },
      take: limite,
      select: transactionSelect,
    });
    return rows.map(toTransactionPaiement).filter((transaction) => typeof transaction.metadata.checkout_session_id === "string");
  },

  async lierPaiement(id, paymentId) {
    await prisma.$transaction((tx) => ajouterMetadata(tx, id, { payment_id: paymentId }));
  },

  async listerEnAttenteInitieesAvant(provider, date, limite) {
    const rows = await prisma.transaction.findMany({
      where: { provider, statut: "EN_ATTENTE", dateInitiation: { lt: date } },
      orderBy: { dateInitiation: "asc" },
      take: limite,
      select: transactionSelect,
    });
    return rows.map(toTransactionPaiement);
  },

  async reserverIntention(verrou, critere, nouvelle) {
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${verrou}))`;
      const existante = await tx.transaction.findFirst({
        where: {
          provider: critere.provider,
          statut: "EN_ATTENTE",
          type: { in: critere.types },
          ...(critere.echeanceId ? { echeanceId: critere.echeanceId } : {}),
          ...(critere.locataireId ? { locataireId: critere.locataireId } : {}),
          ...(critere.bienId ? { bienId: critere.bienId } : {}),
          ...(critere.proprietaireId ? { proprietaireId: critere.proprietaireId } : {}),
        },
        orderBy: { dateInitiation: "desc" },
        select: transactionSelect,
      });
      if (existante) return { existante: toTransactionPaiement(existante) };

      const creee = await tx.transaction.create({
        data: {
          proprietaireId: nouvelle.proprietaireId,
          type: nouvelle.type,
          statut: "EN_ATTENTE",
          montant: nouvelle.montant,
          devise: nouvelle.devise,
          modePaiement: nouvelle.provider,
          provider: nouvelle.provider,
          bienId: nouvelle.bienId ?? null,
          bailId: nouvelle.bailId ?? null,
          echeanceId: nouvelle.echeanceId ?? null,
          locataireId: nouvelle.locataireId ?? null,
          dateEcheance: nouvelle.dateEcheance ?? null,
          note: nouvelle.note ?? null,
          metadata: toJson(nouvelle.metadata),
        },
        select: transactionSelect,
      });
      return { creee: toTransactionPaiement(creee) };
    });
  },

  async listerEnAttentePourEcheances(provider, echeanceIds) {
    if (echeanceIds.length === 0) return [];
    const rows = await prisma.transaction.findMany({
      where: { provider, statut: "EN_ATTENTE", echeanceId: { in: echeanceIds } },
      select: transactionSelect,
    });
    return rows.map(toTransactionPaiement);
  },

  async noterTentativeEchouee(id, tentative) {
    await prisma.$transaction((tx) =>
      ajouterMetadata(tx, id, { derniere_tentative_echouee: { payment_id: tentative.paymentId, date: tentative.date.toISOString() } }),
    );
  },

  async enregistrerSession(id, session) {
    await prisma.$transaction((tx) =>
      ajouterMetadata(tx, id, { checkout_session_id: session.sessionId, checkout_url: session.checkoutUrl }, { transactionId: session.sessionId }),
    );
  },

  async cloturerSiEnAttente(id, cloture) {
    return prisma.$transaction(async (tx) => {
      const actuelle = await tx.transaction.findUnique({ where: { id }, select: { metadata: true } });
      if (!actuelle) return false;
      const updated = await tx.transaction.updateMany({
        where: { id, statut: "EN_ATTENTE" },
        data: {
          statut: cloture.statut,
          dateConfirmation: cloture.date,
          ...(cloture.paymentId ? { transactionId: cloture.paymentId } : {}),
          metadata: toJson({ ...asMetadata(actuelle.metadata), motif_cloture: cloture.motif }),
        },
      });
      return updated.count === 1;
    });
  },

  async signalerAnomalie(id, anomalie) {
    await prisma.$transaction(async (tx) => {
      const actuelle = await tx.transaction.findUnique({ where: { id }, select: { statut: true } });
      if (!actuelle) return;
      await ajouterMetadata(tx, id, { anomalie }, actuelle.statut === "EN_ATTENTE" ? { statut: "ANNULE" } : {});
    });
  },

  async executerEnTransaction(fn, verrou) {
    return prisma.$transaction(async (tx) => {
      if (verrou) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${verrou}))`;
      return fn(creerScope(tx));
    });
  },
};
