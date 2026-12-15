import { StatusCodes } from "http-status-codes";
import { prisma } from "../config/database.js";
import { AppError } from "../utils/AppError.js";
import { ecartJours, jourLocal, jourVersDate } from "../utils/fuseauHoraire.js";
import { PERIODES_PAR_AN, diviserArrondi, equivalentAnnuel, equivalents, estActiveLe, totaux, type ChargeCalcul } from "./calculCharges.js";
import { getFraisVersements } from "./versementLoyer.service.js";
import type { Prisma } from "../generated/prisma/client.js";
import type { ActionHistoriqueCharge } from "../generated/prisma/enums.js";
import type { CategorieChargeInput, ChargeInput, ListeChargesInput } from "../validators/charge.validator.js";

// Gestion des charges de Seek : l'admin recense les services payants et les dépenses ponctuelles,
// la plateforme calcule leurs coûts sur chaque période. Purement informatif : aucun paiement n'est suivi.

/** Horizon des « prochaines échéances » du tableau de bord. */
export const HORIZON_ECHEANCES_JOURS = 30;

export interface AdminActeur {
  id: string;
  email: string;
}

const INCLURE_CATEGORIE = { categorie: { select: { id: true, nom: true } } } as const;
type ChargeLue = Prisma.ChargeGetPayload<{ include: typeof INCLURE_CATEGORIE }>;

const jourDe = (date: Date | null): string | null => (date ? date.toISOString().slice(0, 10) : null);

const pourCalcul = (charge: ChargeLue): ChargeCalcul => ({
  montant: charge.montant,
  periodicite: charge.periodicite,
  statut: charge.statut,
  dateDebut: jourDe(charge.dateDebut)!,
  dateFin: jourDe(charge.dateFin),
});

/** Charge telle que l'admin la consulte : montant saisi (réel) et équivalents par période (estimés). */
const presenter = (charge: ChargeLue, aujourdhui: string) => {
  const prochaineEcheance = jourDe(charge.prochaineEcheance);
  return {
    id: charge.id,
    nom: charge.nom,
    description: charge.description,
    categorie: charge.categorie,
    fournisseur: charge.fournisseur,
    montant: charge.montant,
    periodicite: charge.periodicite,
    dateDebut: jourDe(charge.dateDebut)!,
    prochaineEcheance,
    dateFin: jourDe(charge.dateFin),
    statut: charge.statut,
    estActive: estActiveLe(pourCalcul(charge), aujourdhui),
    equivalents: equivalents(charge),
    joursAvantEcheance: prochaineEcheance ? ecartJours(aujourdhui, prochaineEcheance) : null,
    createdAt: charge.createdAt,
    updatedAt: charge.updatedAt,
  };
};

/** État enregistré dans l'historique : lisible tel quel, même si la catégorie est renommée plus tard. */
const instantane = (charge: ChargeLue) => ({
  nom: charge.nom,
  description: charge.description,
  categorie: charge.categorie.nom,
  fournisseur: charge.fournisseur,
  montant: charge.montant,
  periodicite: charge.periodicite,
  dateDebut: jourDe(charge.dateDebut),
  prochaineEcheance: jourDe(charge.prochaineEcheance),
  dateFin: jourDe(charge.dateFin),
  statut: charge.statut,
});

const tracer = (
  tx: Prisma.TransactionClient,
  chargeId: string,
  action: ActionHistoriqueCharge,
  admin: AdminActeur,
  avant: ReturnType<typeof instantane> | null,
  apres: ReturnType<typeof instantane>
) =>
  tx.chargeHistorique.create({
    data: {
      chargeId,
      action,
      adminId: admin.id,
      adminEmail: admin.email,
      ...(avant ? { avant } : {}),
      apres,
    },
  });

const donneesCharge = (saisie: ChargeInput) => ({
  nom: saisie.nom,
  description: saisie.description,
  categorieId: saisie.categorieId,
  fournisseur: saisie.fournisseur,
  montant: saisie.montant,
  periodicite: saisie.periodicite,
  dateDebut: jourVersDate(saisie.dateDebut),
  prochaineEcheance: saisie.prochaineEcheance ? jourVersDate(saisie.prochaineEcheance) : null,
  dateFin: saisie.dateFin ? jourVersDate(saisie.dateFin) : null,
  statut: saisie.statut,
});

const assertCategorieExiste = async (categorieId: string) => {
  const categorie = await prisma.categorieCharge.findUnique({ where: { id: categorieId }, select: { id: true } });
  if (!categorie) throw new AppError("Catégorie introuvable.", StatusCodes.BAD_REQUEST);
};

const chargerCharge = async (id: string) => {
  const charge = await prisma.charge.findUnique({ where: { id }, include: INCLURE_CATEGORIE });
  if (!charge) throw new AppError("Charge introuvable", StatusCodes.NOT_FOUND);
  return charge;
};

// ─── Charges ──────────────────────────────────────────────────────────────────

export const listerCharges = async (filtres: ListeChargesInput) => {
  const aujourdhui = jourLocal();
  const charges = await prisma.charge.findMany({
    where: {
      ...(filtres.statut ? { statut: filtres.statut } : {}),
      ...(filtres.categorieId ? { categorieId: filtres.categorieId } : {}),
      ...(filtres.ponctuelle === true ? { periodicite: "PONCTUELLE" as const } : {}),
      ...(filtres.ponctuelle === false ? { periodicite: { not: "PONCTUELLE" as const } } : {}),
      ...(filtres.recherche
        ? {
            OR: [
              { nom: { contains: filtres.recherche, mode: "insensitive" as const } },
              { fournisseur: { contains: filtres.recherche, mode: "insensitive" as const } },
            ],
          }
        : {}),
    },
    include: INCLURE_CATEGORIE,
    orderBy: [{ nom: "asc" }],
  });
  return charges.map((charge) => presenter(charge, aujourdhui));
};

export const getCharge = async (id: string) => {
  const charge = await chargerCharge(id);
  const historique = await prisma.chargeHistorique.findMany({
    where: { chargeId: id },
    orderBy: { createdAt: "desc" },
    select: { id: true, action: true, adminEmail: true, avant: true, apres: true, createdAt: true },
  });
  return { ...presenter(charge, jourLocal()), historique };
};

export const creerCharge = async (saisie: ChargeInput, admin: AdminActeur) => {
  await assertCategorieExiste(saisie.categorieId);
  const charge = await prisma.$transaction(async (tx) => {
    const creee = await tx.charge.create({ data: donneesCharge(saisie), include: INCLURE_CATEGORIE });
    await tracer(tx, creee.id, "CREATION", admin, null, instantane(creee));
    return creee;
  });
  return presenter(charge, jourLocal());
};

export const modifierCharge = async (id: string, saisie: ChargeInput, admin: AdminActeur) => {
  const avant = await chargerCharge(id);
  await assertCategorieExiste(saisie.categorieId);
  const charge = await prisma.$transaction(async (tx) => {
    const modifiee = await tx.charge.update({ where: { id }, data: donneesCharge(saisie), include: INCLURE_CATEGORIE });
    const action: ActionHistoriqueCharge = avant.statut !== "RESILIE" && modifiee.statut === "RESILIE" ? "RESILIATION" : "MODIFICATION";
    await tracer(tx, id, action, admin, instantane(avant), instantane(modifiee));
    return modifiee;
  });
  return presenter(charge, jourLocal());
};

/**
 * « Supprimer » une charge la résilie : elle sort des totaux à partir de sa date de fin
 * et garde tout son historique. Une dépense ponctuelle, déjà réglée, ne se résilie pas.
 */
export const resilierCharge = async (id: string, dateFin: string, admin: AdminActeur) => {
  const avant = await chargerCharge(id);
  if (avant.periodicite === "PONCTUELLE") {
    throw new AppError("Une dépense ponctuelle ne se résilie pas : modifiez-la si elle est erronée.", StatusCodes.BAD_REQUEST);
  }
  if (dateFin < jourDe(avant.dateDebut)!) {
    throw new AppError("La date de fin ne peut pas précéder la date de début.", StatusCodes.BAD_REQUEST);
  }
  const charge = await prisma.$transaction(async (tx) => {
    const resiliee = await tx.charge.update({
      where: { id },
      data: { statut: "RESILIE", dateFin: jourVersDate(dateFin) },
      include: INCLURE_CATEGORIE,
    });
    await tracer(tx, id, "RESILIATION", admin, instantane(avant), instantane(resiliee));
    return resiliee;
  });
  return presenter(charge, jourLocal());
};

// ─── Tableau de bord ──────────────────────────────────────────────────────────

/** Bornes « AAAA-MM-JJ » du mois et de l'année d'un jour. */
const bornes = (jour: string) => {
  const [annee, mois] = jour.split("-");
  return { debutMois: `${annee}-${mois}-01`, debutAnnee: `${annee}-01-01`, finAnnee: `${annee}-12-31` };
};

/** Ligne de la répartition qui porte les frais d'envoi des loyers aux propriétaires, payés par Seek. */
export const CATEGORIE_FRAIS_VERSEMENTS = { id: "frais-versements", nom: "Frais de versement des loyers" } as const;

/**
 * Indicateurs des charges : totaux estimés des charges actives sur chaque période, répartition
 * par catégorie, prochaines échéances et dépenses ponctuelles (montants réels saisis).
 * Les frais de versement des loyers, payés par Seek, entrent dans les totaux par leur estimation
 * mensuelle (moyenne des 90 derniers jours) ; leurs montants réels sont donnés à part.
 */
export const getResumeCharges = async () => {
  const aujourdhui = jourLocal();
  const [charges, fraisVersements] = await Promise.all([
    prisma.charge.findMany({ include: INCLURE_CATEGORIE }),
    getFraisVersements(),
  ]);
  const recurrentes = charges.filter((c) => c.periodicite !== "PONCTUELLE");
  const actives = recurrentes.filter((c) => estActiveLe(pourCalcul(c), aujourdhui));

  // Répartition : équivalent annuel exact par catégorie, ramené au mois une seule fois.
  const parCategorie = new Map<string, { categorie: { id: string; nom: string }; annuel: number; nombre: number }>();
  for (const charge of actives) {
    const ligne = parCategorie.get(charge.categorie.id) ?? { categorie: charge.categorie, annuel: 0, nombre: 0 };
    ligne.annuel += equivalentAnnuel(charge);
    ligne.nombre += 1;
    parCategorie.set(charge.categorie.id, ligne);
  }
  if (fraisVersements.estimationMensuelle > 0) {
    parCategorie.set(CATEGORIE_FRAIS_VERSEMENTS.id, {
      categorie: { ...CATEGORIE_FRAIS_VERSEMENTS },
      annuel: fraisVersements.estimationMensuelle * PERIODES_PAR_AN.MOIS,
      nombre: 0,
    });
  }
  const annuelCharges = totaux(actives.map(pourCalcul), aujourdhui).annuelExact;
  const annuelExact = annuelCharges + fraisVersements.estimationMensuelle * PERIODES_PAR_AN.MOIS;
  const parPeriode = {} as Record<keyof typeof PERIODES_PAR_AN, number>;
  for (const periode of Object.keys(PERIODES_PAR_AN) as (keyof typeof PERIODES_PAR_AN)[]) {
    parPeriode[periode] = diviserArrondi(annuelExact, PERIODES_PAR_AN[periode]);
  }
  const repartition = [...parCategorie.values()]
    .map((ligne) => ({
      categorie: ligne.categorie,
      nombre: ligne.nombre,
      mensuel: diviserArrondi(ligne.annuel, PERIODES_PAR_AN.MOIS),
      // Part en pour mille, sur les montants exacts, pour un pourcentage à une décimale.
      partPourMille: annuelExact > 0 ? Math.round((ligne.annuel * 1000) / annuelExact) : 0,
    }))
    .sort((a, b) => b.mensuel - a.mensuel);

  const limite = jourDe(new Date(jourVersDate(aujourdhui).getTime() + HORIZON_ECHEANCES_JOURS * 86_400_000))!;
  const prochaines = actives
    .filter((c) => c.prochaineEcheance && jourDe(c.prochaineEcheance)! >= aujourdhui && jourDe(c.prochaineEcheance)! <= limite)
    .sort((a, b) => a.prochaineEcheance!.getTime() - b.prochaineEcheance!.getTime())
    .map((c) => presenter(c, aujourdhui));

  const { debutMois, debutAnnee, finAnnee } = bornes(aujourdhui);
  const ponctuellesAnnee = charges.filter(
    (c) => c.periodicite === "PONCTUELLE" && jourDe(c.dateDebut)! >= debutAnnee && jourDe(c.dateDebut)! <= finAnnee
  );
  const ponctuellesMois = ponctuellesAnnee.filter((c) => jourDe(c.dateDebut)! >= debutMois && jourDe(c.dateDebut)! <= aujourdhui);

  return {
    aujourdhui,
    convention: "1 an = 365 jours = 52 semaines = 12 mois",
    totauxEstimes: parPeriode,
    servicesActifs: actives.length,
    repartition,
    prochainesEcheances: { horizonJours: HORIZON_ECHEANCES_JOURS, nombre: prochaines.length, charges: prochaines },
    ponctuelles: {
      moisEnCours: ponctuellesMois.reduce((s, c) => s + c.montant, 0),
      anneeEnCours: ponctuellesAnnee.reduce((s, c) => s + c.montant, 0),
      nombreAnnee: ponctuellesAnnee.length,
    },
    /** Frais réellement payés par Seek pour envoyer les loyers, et estimation mensuelle comptée dans les totaux. */
    fraisVersements,
  };
};

// ─── Catégories ───────────────────────────────────────────────────────────────

export const listerCategories = () =>
  prisma.categorieCharge.findMany({
    orderBy: [{ ordre: "asc" }, { nom: "asc" }],
    select: { id: true, nom: true, ordre: true, _count: { select: { charges: true } } },
  });

const nomDejaPris = async (nom: string, saufId?: string) =>
  prisma.categorieCharge.findFirst({
    where: { nom: { equals: nom, mode: "insensitive" }, ...(saufId ? { id: { not: saufId } } : {}) },
    select: { id: true },
  });

export const creerCategorie = async (saisie: CategorieChargeInput) => {
  if (await nomDejaPris(saisie.nom)) throw new AppError("Cette catégorie existe déjà.", StatusCodes.CONFLICT);
  return prisma.categorieCharge.create({ data: saisie });
};

export const modifierCategorie = async (id: string, saisie: CategorieChargeInput) => {
  const categorie = await prisma.categorieCharge.findUnique({ where: { id }, select: { id: true } });
  if (!categorie) throw new AppError("Catégorie introuvable", StatusCodes.NOT_FOUND);
  if (await nomDejaPris(saisie.nom, id)) throw new AppError("Cette catégorie existe déjà.", StatusCodes.CONFLICT);
  return prisma.categorieCharge.update({ where: { id }, data: saisie });
};

/** Une catégorie qui classe encore des charges ne se supprime pas : leur répartition en dépend. */
export const supprimerCategorie = async (id: string) => {
  const categorie = await prisma.categorieCharge.findUnique({
    where: { id },
    select: { id: true, _count: { select: { charges: true } } },
  });
  if (!categorie) throw new AppError("Catégorie introuvable", StatusCodes.NOT_FOUND);
  if (categorie._count.charges > 0) {
    throw new AppError(
      `Cette catégorie classe ${categorie._count.charges} charge(s) : changez-les de catégorie avant de la supprimer.`,
      StatusCodes.CONFLICT
    );
  }
  await prisma.categorieCharge.delete({ where: { id } });
};
