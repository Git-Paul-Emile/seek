import { prisma } from "../config/database.js";
import { AppError } from "../utils/AppError.js";
import { getFrontendBaseUrl } from "../config/external.js";
import { createDiditSession, type DiditWebhookEvent } from "./didit.service.js";

import { emitVerificationSubmitted } from "./socket.service.js";
import { envoyerNotification } from "./notification.service.js";

/** Statuts Didit pendant lesquels une décision est attendue sur la session en cours. */
const STATUTS_DIDIT_EN_EXAMEN = new Set(["In Review", "Resubmitted"]);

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

  /** Démarre la vérification KYC Didit pour un propriétaire ayant accepté les notices. */
  async startDiditVerification(proprietaireId: string, consentAccepted: boolean) {
    if (!consentAccepted) {
      throw new AppError("Votre accord est requis pour démarrer la vérification Didit", 400);
    }

    const proprietaire = await prisma.proprietaire.findUnique({
      where: { id: proprietaireId },
      include: { verification: { select: { diditStatus: true } } },
    });
    if (!proprietaire) throw new AppError("Propriétaire non trouvé", 404);
    if (proprietaire.statutVerification === "VERIFIED") {
      throw new AppError("Votre compte est déjà vérifié", 400);
    }
    // Relancer remplacerait la session examinée : sa décision serait perdue.
    if (proprietaire.verification?.diditStatus && STATUTS_DIDIT_EN_EXAMEN.has(proprietaire.verification.diditStatus)) {
      throw new AppError("Votre vérification est en cours d'examen. Vous serez notifié dès la décision.", 409);
    }

    const session = await createDiditSession(
      proprietaireId,
      `${getFrontendBaseUrl()}/owner/verification?didit=return`,
    );
    const maintenant = new Date();

    await prisma.$transaction([
      prisma.verificationDocuments.upsert({
        where: { proprietaireId },
        create: {
          proprietaireId,
          typePiece: "DIDIT",
          conditionsAcceptees: true,
          diditSessionId: session.session_id,
          diditStatus: session.status,
          diditConsentAt: maintenant,
        },
        update: {
          typePiece: "DIDIT",
          pieceIdentiteRecto: null,
          pieceIdentiteVerso: null,
          selfie: null,
          conditionsAcceptees: true,
          diditSessionId: session.session_id,
          diditStatus: session.status,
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

    return { sessionId: session.session_id, url: session.url, diditStatus: session.status };
  },

  /** Traite les décisions Didit uniquement pour la session active du propriétaire lié. */
  async applyDiditWebhook(event: DiditWebhookEvent): Promise<void> {
    if (event.webhook_type !== "status.updated") return;
    if (!event.session_id || !event.vendor_data || !event.status) return;

    const workflowId = process.env.DIDIT_WORKFLOW_ID?.trim();
    if (workflowId && event.workflow_id && event.workflow_id !== workflowId) return;

    const verification = await prisma.verificationDocuments.findUnique({
      where: { diditSessionId: event.session_id },
    });
    if (!verification || verification.proprietaireId !== event.vendor_data) return;

    const proprietaire = await prisma.proprietaire.findUnique({ where: { id: verification.proprietaireId } });
    if (!proprietaire) return;

    const eventDate = typeof event.created_at === "number" && Number.isFinite(event.created_at)
      ? new Date(event.created_at * 1000)
      : new Date();
    if (verification.diditStatusUpdatedAt && eventDate < verification.diditStatusUpdatedAt) return;

    const mappedStatuses: Record<string, "NOT_VERIFIED" | "PENDING" | "VERIFIED" | "REJECTED"> = {
      "Not Started": "PENDING",
      "In Progress": "PENDING",
      "In Review": "PENDING",
      Resubmitted: "PENDING",
      Approved: "VERIFIED",
      Declined: "REJECTED",
      Abandoned: "NOT_VERIFIED",
      Expired: "NOT_VERIFIED",
      "Kyc Expired": "NOT_VERIFIED",
    };
    const mappedStatus = mappedStatuses[event.status];

    await prisma.$transaction(async (tx) => {
      await tx.verificationDocuments.update({
        where: { id: verification.id },
        data: {
          diditStatus: event.status,
          diditStatusUpdatedAt: eventDate,
          ...(event.status === "Approved"
            ? { motifRejet: null, traitePar: "DIDIT", dateTraitement: eventDate }
            : event.status === "Declined"
              ? { motifRejet: "Didit n'a pas approuvé cette vérification. Vous pouvez réessayer.", traitePar: "DIDIT", dateTraitement: eventDate }
              : {}),
        },
      });

      if (mappedStatus) {
        await tx.proprietaire.update({
          where: { id: verification.proprietaireId },
          data: {
            statutVerification: mappedStatus,
            ...(mappedStatus === "VERIFIED" ? { verifiedAt: eventDate } : mappedStatus === "NOT_VERIFIED" || mappedStatus === "REJECTED" ? { verifiedAt: null } : {}),
          },
        });
      }
    });

    if (event.status === "In Review" && verification.diditStatus !== "In Review") {
      emitVerificationSubmitted(verification.proprietaireId).catch(() => null);
    }

    if (event.status === "Approved" && proprietaire.statutVerification !== "VERIFIED") {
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
