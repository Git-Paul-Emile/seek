import { StatusCodes } from "http-status-codes";
import { prisma } from "../config/database.js";
import { getFrontendBaseUrl } from "../config/external.js";
import { AppError } from "../utils/AppError.js";
import { getConfig } from "./configMonetisation.service.js";
import { estPaiementEnLigneDisponible, ouvrirSessionPaiement } from "./paiementEnLigne.service.js";
import type { StatutAnnonce } from "../generated/prisma/enums.js";

// Abonnements propriétaires : chaque plan (géré par l'admin) relève le nombre d'annonces actives
// qu'un propriétaire peut avoir. Sans abonnement, le quota gratuit de la configuration s'applique.

/** Une annonce compte dans le quota dès qu'elle est soumise : en attente de validation ou publiée. */
export const STATUTS_ANNONCE_ACTIVE: StatutAnnonce[] = ["EN_ATTENTE", "PUBLIE"];

export interface QuotaAnnonces {
  /** false : les abonnements sont coupés, aucun quota ne s'applique. */
  abonnementsActifs: boolean;
  quota: number | null;
  utilisees: number;
  quotaGratuit: number;
  abonnementEnCours: { planNom: string; quotaAnnonces: number; dateFin: Date } | null;
}

/** Quota en vigueur : le plus élevé des abonnements en cours, ou le quota gratuit. */
export const getQuotaAnnonces = async (proprietaireId: string, exclureBienId?: string): Promise<QuotaAnnonces> => {
  const maintenant = new Date();
  const [config, utilisees, abonnements] = await Promise.all([
    getConfig(),
    prisma.bien.count({
      where: {
        proprietaireId,
        statutAnnonce: { in: STATUTS_ANNONCE_ACTIVE },
        ...(exclureBienId ? { id: { not: exclureBienId } } : {}),
      },
    }),
    prisma.abonnementProprietaire.findMany({
      where: { proprietaireId, dateDebut: { lte: maintenant }, dateFin: { gt: maintenant } },
      orderBy: [{ quotaAnnonces: "desc" }, { dateFin: "desc" }],
      take: 1,
      select: { planNom: true, quotaAnnonces: true, dateFin: true },
    }),
  ]);
  const abonnementEnCours = abonnements[0] ?? null;
  return {
    abonnementsActifs: config.abonnementsActifs,
    quota: config.abonnementsActifs ? Math.max(config.quotaAnnoncesGratuites, abonnementEnCours?.quotaAnnonces ?? 0) : null,
    utilisees,
    quotaGratuit: config.quotaAnnoncesGratuites,
    abonnementEnCours,
  };
};

/**
 * Refuse une nouvelle annonce au-delà du quota. Les annonces déjà publiées ne sont jamais retirées :
 * à la fin d'un abonnement, seules les nouvelles soumissions sont bloquées.
 */
export const verifierQuotaAvantSoumission = async (proprietaireId: string, bienId: string) => {
  const { quota, utilisees } = await getQuotaAnnonces(proprietaireId, bienId);
  if (quota !== null && utilisees >= quota) {
    throw new AppError(
      `Vous avez atteint votre limite de ${quota} annonce${quota > 1 ? "s" : ""} active${quota > 1 ? "s" : ""}. Choisissez un abonnement pour en publier davantage, ou retirez une annonce.`,
      StatusCodes.FORBIDDEN
    );
  }
};

const SELECT_PLAN = { id: true, nom: true, description: true, prix: true, dureeJours: true, quotaAnnonces: true, ordre: true } as const;

/** Plans proposés aux propriétaires (vide quand l'admin a coupé les abonnements). */
export const listerPlansActifs = async () => {
  const config = await getConfig();
  if (!config.abonnementsActifs) return [];
  return prisma.planAbonnement.findMany({ where: { actif: true }, orderBy: [{ ordre: "asc" }, { prix: "asc" }], select: SELECT_PLAN });
};

/** Situation du propriétaire : quota, plans à vendre et historique de ses abonnements. */
export const getMonAbonnement = async (proprietaireId: string) => {
  const [quota, plans, historique] = await Promise.all([
    getQuotaAnnonces(proprietaireId),
    listerPlansActifs(),
    prisma.abonnementProprietaire.findMany({
      where: { proprietaireId },
      orderBy: { dateDebut: "desc" },
      take: 24,
      select: { id: true, planNom: true, quotaAnnonces: true, prix: true, dateDebut: true, dateFin: true, transactionId: true },
    }),
  ]);
  return { ...quota, plans, historique, paiementDisponible: estPaiementEnLigneDisponible() };
};

/** Ouvre la page de paiement SasPay d'un plan. L'abonnement est activé à la confirmation du paiement. */
export const initierPaiementAbonnement = async (proprietaireId: string, planId: string) => {
  const config = await getConfig();
  if (!config.abonnementsActifs) {
    throw new AppError("Les abonnements ne sont pas proposés pour le moment.", StatusCodes.SERVICE_UNAVAILABLE);
  }
  if (!estPaiementEnLigneDisponible()) {
    throw new AppError("Le paiement en ligne n'est pas configuré.", StatusCodes.SERVICE_UNAVAILABLE);
  }
  const [plan, proprietaire] = await Promise.all([
    prisma.planAbonnement.findFirst({ where: { id: planId, actif: true } }),
    prisma.proprietaire.findUnique({ where: { id: proprietaireId }, select: { prenom: true, nom: true, email: true, telephone: true } }),
  ]);
  if (!plan) throw new AppError("Ce plan n'est plus proposé.", StatusCodes.NOT_FOUND);
  if (!proprietaire) throw new AppError("Compte propriétaire introuvable.", StatusCodes.NOT_FOUND);
  if (!proprietaire.email) {
    throw new AppError("Ajoutez une adresse e-mail à votre profil avant de payer.", StatusCodes.BAD_REQUEST);
  }

  const session = await ouvrirSessionPaiement({
    critere: { types: ["ABONNEMENT"], proprietaireId },
    // Une page déjà ouverte pour le même plan est réutilisée ; un autre plan la remplace.
    estReutilisable: (enAttente) => enAttente.metadata.plan_id === plan.id,
    transaction: {
      proprietaireId,
      type: "ABONNEMENT",
      montant: plan.prix,
      devise: "XOF",
      note: `Abonnement ${plan.nom}`,
      metadata: { plan_id: plan.id, plan_nom: plan.nom, duree_jours: plan.dureeJours, quota_annonces: plan.quotaAnnonces },
    },
    checkout: {
      customer: { email: proprietaire.email, name: `${proprietaire.prenom} ${proprietaire.nom}`, phone: proprietaire.telephone },
      description: `Abonnement Seek ${plan.nom}`,
      kind: "subscription",
      construireReturnUrl: (transactionId) => `${getFrontendBaseUrl()}/owner/abonnement?paiement=${transactionId}`,
    },
  });
  return { transactionId: session.transactionId, checkoutUrl: session.checkoutUrl };
};

// ─── Admin ────────────────────────────────────────────────────────────────────

export interface PlanAbonnementSaisie {
  nom: string;
  description?: string | null;
  prix: number;
  dureeJours: number;
  quotaAnnonces: number;
  actif?: boolean;
  ordre?: number;
}

export const adminListerPlans = () =>
  prisma.planAbonnement.findMany({
    orderBy: [{ ordre: "asc" }, { prix: "asc" }],
    include: { _count: { select: { abonnements: true } } },
  });

export const adminCreerPlan = async (saisie: PlanAbonnementSaisie) => {
  const existant = await prisma.planAbonnement.findUnique({ where: { nom: saisie.nom } });
  if (existant) throw new AppError(`Un plan « ${saisie.nom} » existe déjà.`, StatusCodes.CONFLICT);
  return prisma.planAbonnement.create({ data: saisie });
};

/** Les abonnements déjà payés gardent le nom, le quota et le prix de leur achat. */
export const adminModifierPlan = async (id: string, saisie: Partial<PlanAbonnementSaisie>) => {
  const plan = await prisma.planAbonnement.findUnique({ where: { id } });
  if (!plan) throw new AppError("Plan introuvable", StatusCodes.NOT_FOUND);
  if (saisie.nom && saisie.nom !== plan.nom) {
    const homonyme = await prisma.planAbonnement.findUnique({ where: { nom: saisie.nom } });
    if (homonyme) throw new AppError(`Un plan « ${saisie.nom} » existe déjà.`, StatusCodes.CONFLICT);
  }
  return prisma.planAbonnement.update({ where: { id }, data: saisie });
};

/** Un plan déjà vendu est désactivé plutôt que supprimé, pour garder l'historique lisible. */
export const adminSupprimerPlan = async (id: string) => {
  const plan = await prisma.planAbonnement.findUnique({ where: { id }, include: { _count: { select: { abonnements: true } } } });
  if (!plan) throw new AppError("Plan introuvable", StatusCodes.NOT_FOUND);
  if (plan._count.abonnements > 0) {
    await prisma.planAbonnement.update({ where: { id }, data: { actif: false } });
    return { supprime: false, desactive: true };
  }
  await prisma.planAbonnement.delete({ where: { id } });
  return { supprime: true, desactive: false };
};

export const adminListerAbonnements = async (params: { page: number; limit: number; enCours?: boolean }) => {
  const maintenant = new Date();
  const where = params.enCours ? { dateDebut: { lte: maintenant }, dateFin: { gt: maintenant } } : {};
  const [items, total] = await Promise.all([
    prisma.abonnementProprietaire.findMany({
      where,
      orderBy: { dateDebut: "desc" },
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      include: { proprietaire: { select: { id: true, prenom: true, nom: true, telephone: true } } },
    }),
    prisma.abonnementProprietaire.count({ where }),
  ]);
  return { items, total, page: params.page, limit: params.limit };
};
