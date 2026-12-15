import { StatusCodes } from "http-status-codes";
import { prisma } from "../config/database.js";
import { AppError } from "../utils/AppError.js";
import { signalerAlerte, signalerErreur } from "../utils/monitoring.js";
import { getPayoutGateway, type PaymentEvent, type PayoutGateway } from "./payment/index.js";
import { estVersementAutomatiqueActif } from "./configMonetisation.service.js";
import { emitBadgeUpdate } from "./socket.service.js";

// Versement des loyers aux propriétaires. Seek encaisse le loyer du locataire, puis envoie au propriétaire
// le montant exact des échéances soldées sur son numéro Mobile Money vérifié. Les frais d'envoi sont débités
// du solde de Seek (mode ADD_ON) et enregistrés comme coût de fonctionnement.
//
// Aucun double versement possible : un envoi est réservé en base avant l'appel, le destinataire est figé,
// et une nouvelle tentative réutilise la même clé d'idempotence (une clé par versement et par génération).

const MINUTE = 60 * 1000;
/** Délai avant de revérifier un versement envoyé dont le résultat n'est pas encore connu. */
export const DELAI_VERIFICATION_MS = 10 * MINUTE;
/** Un envoi réservé mais sans réponse depuis ce délai (serveur arrêté pendant l'appel) est repris. */
const DELAI_ENVOI_INTERROMPU_MS = 15 * MINUTE;
const DELAI_SANS_COMPTE_MS = 60 * MINUTE;
const DELAI_ESSAI_MAX_MS = 6 * 60 * MINUTE;
/** Au-delà, l'équipe est alertée (une seule fois) : l'envoi continue d'être retenté. */
export const TENTATIVES_AVANT_ALERTE = 5;
const TAILLE_LOT = 20;
const TYPE_MESSAGE = "VERSEMENT_LOYER";

export interface DependancesVersement {
  gateway: PayoutGateway;
  maintenant: () => Date;
}

const dependancesParDefaut = (): DependancesVersement => ({ gateway: getPayoutGateway(), maintenant: () => new Date() });

/** Une clé par versement et par génération : une relance manuelle produit un nouvel envoi. */
export const cleIdempotence = (versement: { id: string; generation: number }) => `seek-versement-${versement.id}-${versement.generation}`;

/** Attente avant le prochain essai : 5 min, 10, 20, 40… plafonnée à 6 h. */
export const delaiAvantEssai = (tentatives: number): number => Math.min(5 * MINUTE * 2 ** Math.max(0, tentatives - 1), DELAI_ESSAI_MAX_MS);

/** Montant décimal du prestataire (« 50000.00 ») en FCFA entiers, ou null s'il est absent ou invalide. */
export const versEntier = (decimal: string | null): number | null => {
  if (decimal === null || !/^\d+(\.\d+)?$/.test(decimal.trim())) return null;
  return Math.round(Number(decimal));
};

/** « •• 45 67 » : le numéro n'apparaît jamais en entier dans les messages. */
export const numeroMasque = (numero: string) => `•• ${numero.slice(-4, -2)} ${numero.slice(-2)}`;

const formatMontant = (montant: number, devise: string) => `${montant.toLocaleString("fr-FR")} ${devise === "XOF" ? "FCFA" : devise}`;

const notifierProprietaire = async (versement: { proprietaireId: string; bailId: string | null; bienId: string | null }, titre: string, corps: string) => {
  await prisma.messageInterne.create({
    data: { proprietaireId: versement.proprietaireId, bailId: versement.bailId, bienId: versement.bienId, titre, corps, type: TYPE_MESSAGE },
  });
  emitBadgeUpdate(versement.proprietaireId).catch(() => null);
};

/** Remet le versement en attente pour un prochain essai, avec le même destinataire et la même clé. */
const reporter = async (id: string, motif: string, prochainEssaiLe: Date, compterEssai: boolean) => {
  const versement = await prisma.versementLoyer.update({
    where: { id },
    data: { statut: "A_VERSER", prochainEssaiLe, derniereErreur: motif, ...(compterEssai ? { tentatives: { increment: 1 } } : {}) },
    select: { id: true, tentatives: true, montant: true },
  });
  if (compterEssai && versement.tentatives === TENTATIVES_AVANT_ALERTE) {
    signalerAlerte(`Versement de loyer bloqué après ${TENTATIVES_AVANT_ALERTE} essais : ${motif}`, "versement.bloque", {
      versementId: id,
      montant: versement.montant,
    });
  }
};

export type ResultatEnvoi = "ENVOYE" | "SUSPENDU" | "NON_CONFIGURE" | "DEJA_PRIS" | "SANS_COMPTE" | "REPORTE";

/**
 * Envoie un versement « à verser » dont l'heure d'essai est venue. Sans effet si les versements automatiques
 * sont coupés, si le prestataire n'est pas configuré, ou si un autre traitement l'a déjà pris.
 */
export const envoyerVersement = async (id: string, deps: DependancesVersement = dependancesParDefaut()): Promise<ResultatEnvoi> => {
  if (!(await estVersementAutomatiqueActif())) return "SUSPENDU";
  if (!deps.gateway.isConfigured()) return "NON_CONFIGURE";
  const maintenant = deps.maintenant();

  const reserve = await prisma.versementLoyer.updateMany({
    where: { id, statut: "A_VERSER", OR: [{ prochainEssaiLe: null }, { prochainEssaiLe: { lte: maintenant } }] },
    data: { statut: "EN_COURS", envoyeLe: maintenant, prochainEssaiLe: new Date(maintenant.getTime() + DELAI_VERIFICATION_MS) },
  });
  if (reserve.count === 0) return "DEJA_PRIS";

  const versement = await prisma.versementLoyer.findUniqueOrThrow({
    where: { id },
    include: {
      proprietaire: { select: { prenom: true, nom: true, telephone: true, email: true, compteVersement: true } },
    },
  });

  // Le destinataire est figé au premier envoi d'une génération : une nouvelle tentative avec la même clé
  // doit porter exactement la même demande.
  const compte = versement.proprietaire.compteVersement;
  const destinataire =
    versement.reseau && versement.numero
      ? { reseau: versement.reseau, numero: versement.numero, pays: compte?.pays ?? process.env.SASPAY_COUNTRY ?? "SN" }
      : compte
        ? { reseau: compte.reseau, numero: compte.numero, pays: compte.pays }
        : null;
  if (!destinataire) {
    await reporter(id, "Le propriétaire n'a pas encore enregistré de numéro de réception des loyers.", new Date(maintenant.getTime() + DELAI_SANS_COMPTE_MS), false);
    return "SANS_COMPTE";
  }
  if (!versement.reseau) {
    await prisma.versementLoyer.update({ where: { id }, data: { reseau: destinataire.reseau, numero: destinataire.numero } });
  }

  try {
    const { payoutId } = await deps.gateway.initiatePayout({
      amount: versement.montant,
      currency: versement.devise,
      country: destinataire.pays,
      network: destinataire.reseau,
      msisdn: destinataire.numero,
      recipient: {
        name: `${versement.proprietaire.prenom} ${versement.proprietaire.nom}`,
        phone: versement.proprietaire.telephone,
        email: versement.proprietaire.email,
      },
      description: `Seek : versement de loyer (${versement.echeanceIds.length} échéance${versement.echeanceIds.length > 1 ? "s" : ""})`,
      idempotencyKey: cleIdempotence(versement),
      internalId: versement.id,
    });
    await prisma.versementLoyer.update({ where: { id }, data: { payoutId, derniereErreur: null } });
    return "ENVOYE";
  } catch (erreur) {
    // Refus explicite comme absence de réponse : la même clé sera renvoyée, le prestataire ne créera pas de doublon.
    const motif = erreur instanceof Error ? erreur.message : "Envoi impossible";
    signalerErreur(erreur, "versement.envoi_echec", { versementId: id });
    const tentatives = versement.tentatives + 1;
    await reporter(id, motif, new Date(maintenant.getTime() + delaiAvantEssai(tentatives)), true);
    return "REPORTE";
  }
};

/** Interroge le prestataire sur un versement envoyé et applique son résultat final. */
export const verifierVersement = async (id: string, deps: DependancesVersement = dependancesParDefaut()) => {
  const versement = await prisma.versementLoyer.findUnique({ where: { id } });
  if (!versement || versement.statut !== "EN_COURS" || !versement.payoutId) return;
  const maintenant = deps.maintenant();
  const resultat = await deps.gateway.verifyPayout(versement.payoutId);

  if (resultat.status === "SUCCESS") {
    const montantDebite = versEntier(resultat.debitedAmount);
    const montantRecu = versEntier(resultat.netAmount) ?? versement.montant;
    const fraisSeek = montantDebite !== null ? Math.max(0, montantDebite - montantRecu) : null;
    const applique = await prisma.versementLoyer.updateMany({
      where: { id, statut: "EN_COURS" },
      data: { statut: "VERSE", verseLe: maintenant, montantDebite, montantRecu, fraisSeek, prochainEssaiLe: null, derniereErreur: null },
    });
    if (applique.count === 0) return;
    await notifierProprietaire(
      versement,
      "Loyer versé",
      `${formatMontant(montantRecu, versement.devise)} ont été envoyés sur votre numéro ${numeroMasque(versement.numero ?? "")}.`
    );
    // Le propriétaire doit recevoir la somme due : un écart signifie que les frais lui ont été retirés.
    if (montantRecu < versement.montant) {
      signalerAlerte("Versement de loyer incomplet : des frais ont été retirés au propriétaire", "versement.incomplet", {
        versementId: id,
        du: versement.montant,
        recu: montantRecu,
        modeFrais: resultat.feeChargeMode,
      });
    }
    return;
  }

  if (resultat.status === "FAILED") {
    const applique = await prisma.versementLoyer.updateMany({
      where: { id, statut: "EN_COURS" },
      data: { statut: "ECHEC", prochainEssaiLe: null, derniereErreur: "Versement refusé par l'opérateur Mobile Money." },
    });
    if (applique.count === 0) return;
    await notifierProprietaire(
      versement,
      "Versement de loyer refusé",
      `Le versement de ${formatMontant(versement.montant, versement.devise)} sur votre numéro ${numeroMasque(versement.numero ?? "")} a été refusé par l'opérateur. Vérifiez votre numéro de réception : l'équipe Seek relancera le versement.`
    );
    signalerAlerte("Versement de loyer refusé par l'opérateur", "versement.refuse", { versementId: id, montant: versement.montant });
    return;
  }

  if (resultat.status === "NOT_FOUND") {
    signalerAlerte("Versement de loyer introuvable chez le prestataire", "versement.introuvable", { versementId: id });
  }
  // En attente ou inconnu : nouvelle vérification plus tard.
  await prisma.versementLoyer.updateMany({
    where: { id, statut: "EN_COURS" },
    data: { prochainEssaiLe: new Date(maintenant.getTime() + DELAI_VERIFICATION_MS) },
  });
};

/**
 * Webhook du prestataire : retourne true si l'événement concerne un versement (payout), traité ici,
 * false s'il concerne un paiement entrant.
 */
export const traiterEvenementVersement = async (event: PaymentEvent, deps: DependancesVersement = dependancesParDefaut()): Promise<boolean> => {
  if (event.type === "IGNORED" || !event.paymentId) return false;
  const versement = await prisma.versementLoyer.findUnique({ where: { payoutId: event.paymentId }, select: { id: true } });
  if (!versement) return false;
  await verifierVersement(versement.id, deps);
  return true;
};

/** Tâche planifiée : reprend les envois interrompus, envoie les versements dus, vérifie ceux en cours. */
export const traiterVersementsEnAttente = async (deps: DependancesVersement = dependancesParDefaut()) => {
  if (!(await estVersementAutomatiqueActif()) || !deps.gateway.isConfigured()) return { envoyes: 0, verifies: 0 };
  const maintenant = deps.maintenant();

  await prisma.versementLoyer.updateMany({
    where: { statut: "EN_COURS", payoutId: null, envoyeLe: { lt: new Date(maintenant.getTime() - DELAI_ENVOI_INTERROMPU_MS) } },
    data: { statut: "A_VERSER", prochainEssaiLe: maintenant },
  });

  const dus = await prisma.versementLoyer.findMany({
    where: { statut: "A_VERSER", OR: [{ prochainEssaiLe: null }, { prochainEssaiLe: { lte: maintenant } }] },
    orderBy: { createdAt: "asc" },
    take: TAILLE_LOT,
    select: { id: true },
  });
  let envoyes = 0;
  for (const { id } of dus) {
    if ((await envoyerVersement(id, deps)) === "ENVOYE") envoyes += 1;
  }

  const enCours = await prisma.versementLoyer.findMany({
    where: { statut: "EN_COURS", payoutId: { not: null }, prochainEssaiLe: { lte: maintenant } },
    orderBy: { envoyeLe: "asc" },
    take: TAILLE_LOT,
    select: { id: true },
  });
  for (const { id } of enCours) {
    await verifierVersement(id, deps).catch((erreur: unknown) => signalerErreur(erreur, "versement.verification_echec", { versementId: id }));
  }
  return { envoyes, verifies: enCours.length };
};

/**
 * Relance les versements d'un propriétaire après un changement de numéro : les versements refusés repartent
 * avec une nouvelle clé vers le nouveau numéro, ceux en attente sont tentés tout de suite.
 */
export const relancerVersementsProprietaire = async (proprietaireId: string) => {
  await prisma.versementLoyer.updateMany({
    where: { proprietaireId, statut: "ECHEC" },
    data: { statut: "A_VERSER", generation: { increment: 1 }, tentatives: 0, reseau: null, numero: null, payoutId: null, prochainEssaiLe: null },
  });
  // Ceux qui attendaient un numéro partent tout de suite ; un envoi déjà tenté garde son destinataire et sa clé.
  await prisma.versementLoyer.updateMany({ where: { proprietaireId, statut: "A_VERSER" }, data: { prochainEssaiLe: null } });
  const aEnvoyer = await prisma.versementLoyer.findMany({ where: { proprietaireId, statut: "A_VERSER" }, select: { id: true } });
  for (const { id } of aEnvoyer) {
    await envoyerVersement(id).catch((erreur: unknown) => signalerErreur(erreur, "versement.relance_echec", { versementId: id }));
  }
};

// ─── Administration ───────────────────────────────────────────────────────────

/** Relance manuelle d'un versement refusé : nouvelle génération, donc nouvel envoi vers le numéro actuel. */
export const relancerVersement = async (id: string) => {
  const versement = await prisma.versementLoyer.findUnique({ where: { id }, select: { statut: true } });
  if (!versement) throw new AppError("Versement introuvable", StatusCodes.NOT_FOUND);
  if (versement.statut === "ECHEC") {
    await prisma.versementLoyer.update({
      where: { id },
      data: { statut: "A_VERSER", generation: { increment: 1 }, tentatives: 0, reseau: null, numero: null, payoutId: null, prochainEssaiLe: null, derniereErreur: null },
    });
  } else if (versement.statut === "A_VERSER") {
    await prisma.versementLoyer.update({ where: { id }, data: { prochainEssaiLe: null } });
  } else {
    throw new AppError("Seul un versement refusé ou en attente peut être relancé.", StatusCodes.CONFLICT);
  }
  const resultat = await envoyerVersement(id);
  return { resultat };
};

const SELECT_VERSEMENT = {
  id: true,
  montant: true,
  devise: true,
  statut: true,
  tentatives: true,
  derniereErreur: true,
  reseau: true,
  numero: true,
  envoyeLe: true,
  verseLe: true,
  montantRecu: true,
  fraisSeek: true,
  echeanceIds: true,
  createdAt: true,
  bienId: true,
} as const;

export const listerVersementsAdmin = async (filtres: { statut?: "A_VERSER" | "EN_COURS" | "VERSE" | "ECHEC"; page: number; limit: number }) => {
  const where = filtres.statut ? { statut: filtres.statut } : {};
  const [total, versements] = await Promise.all([
    prisma.versementLoyer.count({ where }),
    prisma.versementLoyer.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (filtres.page - 1) * filtres.limit,
      take: filtres.limit,
      select: { ...SELECT_VERSEMENT, proprietaire: { select: { id: true, prenom: true, nom: true, telephone: true } } },
    }),
  ]);
  return { versements, pagination: { page: filtres.page, limit: filtres.limit, total, totalPages: Math.max(1, Math.ceil(total / filtres.limit)) } };
};

/** Frais d'envoi réellement payés par Seek et estimation mensuelle (moyenne des 90 derniers jours). */
export const getFraisVersements = async (maintenant = new Date()) => {
  const debutMois = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), 1));
  const debutAnnee = new Date(Date.UTC(maintenant.getUTCFullYear(), 0, 1));
  const il90Jours = new Date(maintenant.getTime() - 90 * 24 * 60 * MINUTE);
  const somme = async (depuis: Date) =>
    (await prisma.versementLoyer.aggregate({ where: { statut: "VERSE", verseLe: { gte: depuis } }, _sum: { fraisSeek: true } }))._sum.fraisSeek ?? 0;
  const [moisEnCours, anneeEnCours, sur90Jours] = await Promise.all([somme(debutMois), somme(debutAnnee), somme(il90Jours)]);
  return { moisEnCours, anneeEnCours, estimationMensuelle: Math.round(sur90Jours / 3) };
};

export const getResumeVersementsAdmin = async () => {
  const debutMois = new Date();
  debutMois.setUTCDate(1);
  debutMois.setUTCHours(0, 0, 0, 0);
  const [parStatut, verseMois, frais, actifs] = await Promise.all([
    prisma.versementLoyer.groupBy({ by: ["statut"], _count: { _all: true }, _sum: { montant: true } }),
    prisma.versementLoyer.aggregate({ where: { statut: "VERSE", verseLe: { gte: debutMois } }, _sum: { montantRecu: true }, _count: { _all: true } }),
    getFraisVersements(),
    estVersementAutomatiqueActif(),
  ]);
  const ligne = (statut: string) => {
    const trouve = parStatut.find((p) => p.statut === statut);
    return { nombre: trouve?._count._all ?? 0, montant: trouve?._sum.montant ?? 0 };
  };
  return {
    versementsAutomatiques: actifs,
    prestataireConfigure: getPayoutGateway().isConfigured(),
    aVerser: ligne("A_VERSER"),
    enCours: ligne("EN_COURS"),
    echecs: ligne("ECHEC"),
    verseCeMois: { nombre: verseMois._count._all, montant: verseMois._sum.montantRecu ?? 0 },
    frais,
  };
};

// ─── Propriétaire ─────────────────────────────────────────────────────────────

export const listerMesVersements = async (proprietaireId: string, page: number, limit: number) => {
  const where = { proprietaireId };
  const [total, versements] = await Promise.all([
    prisma.versementLoyer.count({ where }),
    prisma.versementLoyer.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      select: { id: true, montant: true, devise: true, statut: true, reseau: true, numero: true, verseLe: true, montantRecu: true, createdAt: true, echeanceIds: true, bienId: true },
    }),
  ]);
  return { versements, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } };
};
