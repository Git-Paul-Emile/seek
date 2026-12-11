import { prisma } from "../config/database.js";
import { AppError } from "../utils/AppError.js";
import { getFrontendBaseUrl } from "../config/external.js";
import {
  createDiditSession,
  normaliserStatutDidit,
  recupererSessionDidit,
  type DiditWebhookEvent,
  type StatutDidit,
} from "./didit.service.js";

import { emitVerificationSubmitted } from "./socket.service.js";
import { envoyerNotification } from "./notification.service.js";
import { signalerErreur } from "../utils/monitoring.js";

type StatutVerificationProprietaire = "NOT_VERIFIED" | "PENDING" | "VERIFIED" | "REJECTED";

/** Une décision de Didit est attendue : relancer remplacerait la session examinée et perdrait cette décision. */
const STATUTS_DIDIT_EN_EXAMEN = new Set<StatutDidit>(["In Review"]);
/** La session peut être reprise là où l'utilisateur s'est arrêté, sans en créer (ni en payer) une nouvelle. */
const STATUTS_DIDIT_REPRENABLES = new Set<StatutDidit>(["Not Started", "In Progress", "Awaiting User", "Resubmitted"]);

const STATUT_PROPRIETAIRE_PAR_STATUT_DIDIT: Record<StatutDidit, StatutVerificationProprietaire> = {
  "Not Started": "PENDING",
  "In Progress": "PENDING",
  "Awaiting User": "PENDING",
  "In Review": "PENDING",
  Resubmitted: "PENDING",
  Approved: "VERIFIED",
  Declined: "REJECTED",
  Abandoned: "NOT_VERIFIED",
  Expired: "NOT_VERIFIED",
  "Kyc Expired": "NOT_VERIFIED",
};

/** Délai laissé au webhook avant que la réconciliation n'interroge Didit. */
const DELAI_AVANT_RECONCILIATION_DIDIT_MS = 10 * 60 * 1000;
const TAILLE_LOT_RECONCILIATION_DIDIT = 50;

interface VerificationDidit {
  id: string;
  proprietaireId: string;
  diditStatus: string | null;
  diditStatusUpdatedAt: Date | null;
}

/**
 * Applique un statut Didit à la vérification et au propriétaire, puis prévient les intéressés.
 * Utilisé par le webhook, par la reprise d'une session et par la réconciliation périodique.
 */
const appliquerStatutDidit = async (verification: VerificationDidit, statut: StatutDidit, dateStatut: Date): Promise<void> => {
  const proprietaire = await prisma.proprietaire.findUnique({ where: { id: verification.proprietaireId } });
  if (!proprietaire) return;
  const statutProprietaire = STATUT_PROPRIETAIRE_PAR_STATUT_DIDIT[statut];
  const statutPrecedent = normaliserStatutDidit(verification.diditStatus);

  await prisma.$transaction(async (tx) => {
    await tx.verificationDocuments.update({
      where: { id: verification.id },
      data: {
        diditStatus: statut,
        diditStatusUpdatedAt: dateStatut,
        ...(statut === "Approved"
          ? { motifRejet: null, traitePar: "DIDIT", dateTraitement: dateStatut }
          : statut === "Declined"
            ? { motifRejet: "Didit n'a pas approuvé cette vérification. Vous pouvez réessayer.", traitePar: "DIDIT", dateTraitement: dateStatut }
            : {}),
      },
    });
    await tx.proprietaire.update({
      where: { id: verification.proprietaireId },
      data: {
        statutVerification: statutProprietaire,
        ...(statutProprietaire === "VERIFIED"
          ? { verifiedAt: dateStatut }
          : statutProprietaire === "NOT_VERIFIED" || statutProprietaire === "REJECTED"
            ? { verifiedAt: null }
            : {}),
      },
    });
  });

  if (statut === "In Review" && statutPrecedent !== "In Review") {
    emitVerificationSubmitted(verification.proprietaireId).catch(() => null);
  }
  if (statut === "Approved" && proprietaire.statutVerification !== "VERIFIED") {
    envoyerNotification({
      type: "ALERTE",
      telephone: proprietaire.telephone,
      email: proprietaire.email ?? undefined,
      sujet: "Compte vérifié – Badge confiance activé",
      contenu: "Félicitations ! Didit a vérifié votre identité. Votre badge de confiance est maintenant actif sur vos annonces.",
      proprietaireId: proprietaire.id,
      noSmsEmail: true,
    }).catch(() => null);
  }
};

export interface VerificationStatus {
  proprietaireId: string;
  statut: "NOT_VERIFIED" | "PENDING" | "VERIFIED" | "REJECTED";
  verifiedAt: Date | null;
  documents?: {
    typePiece: string;
    pieceIdentiteRecto: string | null;
    pieceIdentiteVerso: string | null;
    selfie: string | null;
    conditionsAcceptees: boolean;
    diditStatus?: string | null;
    motifRejet?: string | null;
    traitePar?: string | null;
    dateTraitement?: Date | null;
  };
}

export interface ProprietaireWithVerification {
  id: string;
  prenom: string;
  nom: string;
  telephone: string;
  email: string | null;
  statutVerification: "NOT_VERIFIED" | "PENDING" | "VERIFIED" | "REJECTED";
  verifiedAt: Date | null;
  createdAt: Date;
  verification: {
    id: string;
    typePiece: string;
    pieceIdentiteRecto: string | null;
    pieceIdentiteVerso: string | null;
    selfie: string | null;
    conditionsAcceptees: boolean;
    diditSessionId: string | null;
    diditStatus: string | null;
    motifRejet: string | null;
    traitePar: string | null;
    dateTraitement: Date | null;
    createdAt: Date;
  } | null;
}

export const verificationService = {
  /**
   * Récupère le statut de vérification d'un propriétaire
   */
  async getStatus(proprietaireId: string): Promise<VerificationStatus> {
    const proprietaire = await prisma.proprietaire.findUnique({
      where: { id: proprietaireId },
      include: {
        verification: true,
      },
    });

    if (!proprietaire) {
      throw new AppError("Propriétaire non trouvé", 404);
    }

    return {
      proprietaireId: proprietaire.id,
      statut: proprietaire.statutVerification,
      verifiedAt: proprietaire.verifiedAt,
      documents: proprietaire.verification
        ? {
            typePiece: proprietaire.verification.typePiece,
            pieceIdentiteRecto: proprietaire.verification.pieceIdentiteRecto,
            pieceIdentiteVerso: proprietaire.verification.pieceIdentiteVerso,
            selfie: proprietaire.verification.selfie,
            conditionsAcceptees: proprietaire.verification.conditionsAcceptees,
            diditStatus: proprietaire.verification.diditStatus,
            motifRejet: proprietaire.verification.motifRejet,
            traitePar: proprietaire.verification.traitePar,
            dateTraitement: proprietaire.verification.dateTraitement,
          }
        : undefined,
    };
  },

  /**
   * Récupère toutes les demandes en attente (pour l'admin)
   */
  async getPendingVerifications(): Promise<ProprietaireWithVerification[]> {
    const proprietaires = await prisma.proprietaire.findMany({
      where: {
        statutVerification: "PENDING",
      },
      include: {
        verification: true,
      },
      orderBy: {
        updatedAt: "desc",
      },
    });

    return proprietaires
      .filter((p) => !p.verification?.diditSessionId || p.verification.diditStatus === "In Review")
      .map((p) => ({
      id: p.id,
      prenom: p.prenom,
      nom: p.nom,
      telephone: p.telephone,
      email: p.email,
      statutVerification: p.statutVerification,
      verifiedAt: p.verifiedAt,
      createdAt: p.createdAt,
      verification: p.verification
        ? {
            id: p.verification.id,
            typePiece: p.verification.typePiece,
            pieceIdentiteRecto: p.verification.pieceIdentiteRecto,
            pieceIdentiteVerso: p.verification.pieceIdentiteVerso,
            selfie: p.verification.selfie,
            conditionsAcceptees: p.verification.conditionsAcceptees,
            diditSessionId: p.verification.diditSessionId,
            diditStatus: p.verification.diditStatus,
            motifRejet: p.verification.motifRejet,
            traitePar: p.verification.traitePar,
            dateTraitement: p.verification.dateTraitement,
            createdAt: p.verification.createdAt,
          }
        : null,
      }));
  },

  /**
   * Soumet une demande de vérification d'identité
   */
  async submitVerification(
    proprietaireId: string,
    data: {
      typePiece: string;
      pieceIdentiteRecto: string;
      pieceIdentiteVerso?: string;
      selfie: string;
      conditionsAcceptees: boolean;
    }
  ): Promise<VerificationStatus> {
    const proprietaire = await prisma.proprietaire.findUnique({
      where: { id: proprietaireId },
    });

    if (!proprietaire) {
      throw new AppError("Propriétaire non trouvé", 404);
    }

    if (proprietaire.statutVerification === "VERIFIED") {
      throw new AppError("Votre compte est déjà vérifié", 400);
    }

    // Créer ou mettre à jour les documents de vérification
    await prisma.verificationDocuments.upsert({
      where: { proprietaireId },
      create: {
        proprietaireId,
        typePiece: data.typePiece,
        pieceIdentiteRecto: data.pieceIdentiteRecto,
        pieceIdentiteVerso: data.pieceIdentiteVerso || null,
        selfie: data.selfie,
        conditionsAcceptees: data.conditionsAcceptees,
      },
      update: {
        typePiece: data.typePiece,
        pieceIdentiteRecto: data.pieceIdentiteRecto,
        pieceIdentiteVerso: data.pieceIdentiteVerso || null,
        selfie: data.selfie,
        conditionsAcceptees: data.conditionsAcceptees,
        motifRejet: null,
        traitePar: null,
        dateTraitement: null,
      },
    });

    // Mettre à jour le statut du propriétaire
    await prisma.proprietaire.update({
      where: { id: proprietaireId },
      data: {
        statutVerification: "PENDING",
      },
    });

    // Notifier les admins en temps réel
    emitVerificationSubmitted(proprietaireId).catch(() => null);

    return this.getStatus(proprietaireId);
  },

  /**
   * Démarre ou reprend la vérification Didit.
   * Une session encore en cours est reprise via son lien Didit : pas de nouvelle session facturée.
   * url vaut null quand Didit a déjà rendu sa décision : le front recharge alors le statut.
   */
  async startDiditVerification(proprietaireId: string, consentAccepted: boolean) {
    const proprietaire = await prisma.proprietaire.findUnique({
      where: { id: proprietaireId },
      include: { verification: { select: { id: true, proprietaireId: true, diditSessionId: true, diditStatus: true, diditStatusUpdatedAt: true } } },
    });
    if (!proprietaire) throw new AppError("Propriétaire non trouvé", 404);
    if (proprietaire.statutVerification === "VERIFIED") {
      throw new AppError("Votre compte est déjà vérifié", 400);
    }

    const verification = proprietaire.verification;
    const statutConnu = normaliserStatutDidit(verification?.diditStatus);
    if (statutConnu && STATUTS_DIDIT_EN_EXAMEN.has(statutConnu)) {
      throw new AppError("Votre vérification est en cours d'examen. Vous serez notifié dès la décision.", 409);
    }

    if (verification?.diditSessionId && statutConnu && STATUTS_DIDIT_REPRENABLES.has(statutConnu)) {
      const etat = await recupererSessionDidit(verification.diditSessionId);
      const maintenant = new Date();
      if (etat?.status && etat.status !== statutConnu) await appliquerStatutDidit(verification, etat.status, maintenant);

      const encoreValide = !etat?.expiresAt || etat.expiresAt > maintenant;
      if (etat?.status && STATUTS_DIDIT_REPRENABLES.has(etat.status) && etat.sessionUrl && encoreValide) {
        return { sessionId: verification.diditSessionId, url: etat.sessionUrl, diditStatus: etat.status };
      }
      if (etat?.status && STATUTS_DIDIT_EN_EXAMEN.has(etat.status)) {
        throw new AppError("Votre vérification est en cours d'examen. Vous serez notifié dès la décision.", 409);
      }
      if (etat?.status === "Approved") {
        return { sessionId: verification.diditSessionId, url: null, diditStatus: etat.status };
      }
      // Session expirée, abandonnée ou refusée : une nouvelle session est nécessaire.
    }

    if (!consentAccepted) {
      throw new AppError("Votre accord est requis pour démarrer la vérification Didit", 400);
    }

    const session = await createDiditSession(
      proprietaireId,
      `${getFrontendBaseUrl()}/owner/verification?didit=return`,
    );
    const maintenant = new Date();
    const statutInitial = normaliserStatutDidit(session.status) ?? "Not Started";

    await prisma.$transaction([
      prisma.verificationDocuments.upsert({
        where: { proprietaireId },
        create: {
          proprietaireId,
          typePiece: "DIDIT",
          conditionsAcceptees: true,
          diditSessionId: session.session_id,
          diditStatus: statutInitial,
          diditConsentAt: maintenant,
        },
        update: {
          typePiece: "DIDIT",
          pieceIdentiteRecto: null,
          pieceIdentiteVerso: null,
          selfie: null,
          conditionsAcceptees: true,
          diditSessionId: session.session_id,
          diditStatus: statutInitial,
          diditConsentAt: maintenant,
          diditStatusUpdatedAt: null,
          motifRejet: null,
          traitePar: null,
          dateTraitement: null,
        },
      }),
      prisma.proprietaire.update({
        where: { id: proprietaireId },
        data: { statutVerification: "PENDING", verifiedAt: null },
      }),
    ]);

    return { sessionId: session.session_id, url: session.url, diditStatus: statutInitial };
  },

  /** Traite les décisions Didit uniquement pour la session active du propriétaire lié. */
  async applyDiditWebhook(event: DiditWebhookEvent): Promise<void> {
    if (event.webhook_type !== "status.updated") return;
    const statut = normaliserStatutDidit(event.status);
    if (!event.session_id || !event.vendor_data || !statut) return;

    const workflowId = process.env.DIDIT_WORKFLOW_ID?.trim();
    if (workflowId && event.workflow_id && event.workflow_id !== workflowId) return;

    const verification = await prisma.verificationDocuments.findUnique({
      where: { diditSessionId: event.session_id },
      select: { id: true, proprietaireId: true, diditStatus: true, diditStatusUpdatedAt: true },
    });
    if (!verification || verification.proprietaireId !== event.vendor_data) return;

    const dateEvenement = typeof event.created_at === "number" && Number.isFinite(event.created_at)
      ? new Date(event.created_at * 1000)
      : new Date();
    // Un événement plus ancien que le dernier statut connu (webhook rejoué ou réconciliation plus récente) est ignoré.
    if (verification.diditStatusUpdatedAt && dateEvenement < verification.diditStatusUpdatedAt) return;

    await appliquerStatutDidit(verification, statut, dateEvenement);
  },

  /**
   * Tâche planifiée : interroge Didit pour les vérifications restées en attente sans nouvelles,
   * pour rattraper un webhook perdu ou un abandon jamais notifié.
   */
  async reconcilierVerificationsDidit(): Promise<{ misesAJour: number; erreurs: number }> {
    const bilan = { misesAJour: 0, erreurs: 0 };
    if (!process.env.DIDIT_API_KEY?.trim()) return bilan;

    const limite = new Date(Date.now() - DELAI_AVANT_RECONCILIATION_DIDIT_MS);
    const enAttente = await prisma.verificationDocuments.findMany({
      where: { typePiece: "DIDIT", diditSessionId: { not: null }, updatedAt: { lt: limite }, proprietaire: { statutVerification: "PENDING" } },
      select: { id: true, proprietaireId: true, diditSessionId: true, diditStatus: true, diditStatusUpdatedAt: true },
      orderBy: { updatedAt: "asc" },
      take: TAILLE_LOT_RECONCILIATION_DIDIT,
    });

    for (const verification of enAttente) {
      if (!verification.diditSessionId) continue;
      try {
        const etat = await recupererSessionDidit(verification.diditSessionId);
        if (etat?.status && etat.status !== normaliserStatutDidit(verification.diditStatus)) {
          await appliquerStatutDidit(verification, etat.status, new Date());
          bilan.misesAJour += 1;
        } else {
          // Rien de nouveau : on touche la ligne pour que le lot suivant passe aux autres dossiers.
          await prisma.verificationDocuments.update({ where: { id: verification.id }, data: { diditStatus: verification.diditStatus } });
        }
      } catch (error) {
        bilan.erreurs += 1;
        signalerErreur(error, "didit.reconciliation_echec", { verificationId: verification.id });
      }
    }
    return bilan;
  },

  /**
   * Approuve la vérification d'un propriétaire (admin)
   */
  async approve(
    proprietaireId: string,
    adminId: string
  ): Promise<VerificationStatus> {
    const proprietaire = await prisma.proprietaire.findUnique({
      where: { id: proprietaireId },
      include: { verification: true },
    });

    if (!proprietaire) {
      throw new AppError("Propriétaire non trouvé", 404);
    }

    if (proprietaire.statutVerification !== "PENDING") {
      throw new AppError("Ce propriétaire n'a pas de demande en attente", 400);
    }

    if (!proprietaire.verification) {
      throw new AppError("Aucun document de vérification trouvé pour ce propriétaire", 400);
    }

    await prisma.$transaction([
      prisma.proprietaire.update({
        where: { id: proprietaireId },
        data: {
          statutVerification: "VERIFIED",
          verifiedAt: new Date(),
        },
      }),
      prisma.verificationDocuments.update({
        where: { proprietaireId },
        data: {
          traitePar: adminId,
          dateTraitement: new Date(),
          motifRejet: null,
        },
      }),
    ]);

    // Notifier le propriétaire via notification in-app (sans SMS/email)
    envoyerNotification({
      type: "ALERTE",
      telephone: proprietaire.telephone,
      email: proprietaire.email ?? undefined,
      sujet: "Compte vérifié – Badge confiance activé",
      contenu: "Félicitations ! Votre identité a été vérifiée. Votre badge de confiance est maintenant actif sur vos annonces.",
      proprietaireId,
      noSmsEmail: true,
    }).catch(() => null);

    return this.getStatus(proprietaireId);
  },

  /**
   * Rejette la vérification d'un propriétaire (admin)
   */
  async reject(
    proprietaireId: string,
    adminId: string,
    motif: string
  ): Promise<VerificationStatus> {
    const proprietaire = await prisma.proprietaire.findUnique({
      where: { id: proprietaireId },
      include: { verification: true },
    });

    if (!proprietaire) {
      throw new AppError("Propriétaire non trouvé", 404);
    }

    if (proprietaire.statutVerification !== "PENDING") {
      throw new AppError("Ce propriétaire n'a pas de demande en attente", 400);
    }

    if (!proprietaire.verification) {
      throw new AppError("Aucun document de vérification trouvé pour ce propriétaire", 400);
    }

    await prisma.$transaction([
      prisma.proprietaire.update({
        where: { id: proprietaireId },
        data: {
          statutVerification: "REJECTED",
          verifiedAt: null,
        },
      }),
      prisma.verificationDocuments.update({
        where: { proprietaireId },
        data: {
          motifRejet: motif,
          traitePar: adminId,
          dateTraitement: new Date(),
        },
      }),
    ]);

    return this.getStatus(proprietaireId);
  },

  /**
   * Annule la demande de vérification (propriétaire)
   */
  async cancel(proprietaireId: string): Promise<VerificationStatus> {
    const proprietaire = await prisma.proprietaire.findUnique({
      where: { id: proprietaireId },
    });

    if (!proprietaire) {
      throw new AppError("Propriétaire non trouvé", 404);
    }

    if (proprietaire.statutVerification !== "PENDING") {
      throw new AppError("Aucune demande en cours à annuler", 400);
    }

    await prisma.proprietaire.update({
      where: { id: proprietaireId },
      data: {
        statutVerification: "NOT_VERIFIED",
      },
    });

    // Supprimer les documents
    await prisma.verificationDocuments.delete({
      where: { proprietaireId },
    }).catch(() => {});

    return this.getStatus(proprietaireId);
  },
};
