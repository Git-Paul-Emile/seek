// Calcul des charges, sans accès à la base : fonctions pures, testées à part.
//
// Convention de conversion : 1 an = 365 jours = 52 semaines = 12 mois.
// Chaque charge récurrente est ramenée à son équivalent annuel, qui reste un entier exact
// (montant en FCFA entiers × 365, 52, 12 ou 1). Les autres périodes en sont déduites par une
// seule division, arrondie à l'unité au dernier moment : aucune erreur d'arrondi ne s'accumule,
// et les totaux sont calculés sur la somme exacte des équivalents annuels.

export type Periode = "JOUR" | "SEMAINE" | "MOIS" | "ANNEE";
export type PeriodiciteCharge = Periode | "PONCTUELLE";
export type StatutCharge = "ACTIF" | "SUSPENDU" | "RESILIE";

export const PERIODES: readonly Periode[] = ["JOUR", "SEMAINE", "MOIS", "ANNEE"];

/** Nombre de périodes dans une année. */
export const PERIODES_PAR_AN: Record<Periode, number> = { JOUR: 365, SEMAINE: 52, MOIS: 12, ANNEE: 1 };

/** Ce dont le calcul a besoin. Les jours sont des chaînes « AAAA-MM-JJ », comparables entre elles. */
export interface ChargeCalcul {
  montant: number;
  periodicite: PeriodiciteCharge;
  statut: StatutCharge;
  dateDebut: string;
  dateFin: string | null;
}

/** Montant d'une période : saisi par l'admin (réel) ou déduit par conversion (estimé). */
export interface Montant {
  montant: number;
  estime: boolean;
}

/** Arrondi à l'unité la plus proche (moitié vers le haut) de a / b, pour a ≥ 0 et b > 0 entiers. */
export const diviserArrondi = (a: number, b: number): number => Math.floor((2 * a + b) / (2 * b));

/** Équivalent annuel exact d'une charge récurrente, en FCFA entiers. */
export const equivalentAnnuel = (charge: Pick<ChargeCalcul, "montant" | "periodicite">): number => {
  if (charge.periodicite === "PONCTUELLE") return 0;
  return charge.montant * PERIODES_PAR_AN[charge.periodicite];
};

/**
 * Coût d'une charge récurrente sur chaque période. La période de sa périodicité donne le montant saisi ;
 * les autres sont des estimations. Une dépense ponctuelle n'a pas d'équivalent périodique.
 */
export const equivalents = (charge: Pick<ChargeCalcul, "montant" | "periodicite">): Record<Periode, Montant> | null => {
  if (charge.periodicite === "PONCTUELLE") return null;
  const annuel = equivalentAnnuel(charge);
  const resultat = {} as Record<Periode, Montant>;
  for (const periode of PERIODES) {
    resultat[periode] =
      periode === charge.periodicite
        ? { montant: charge.montant, estime: false }
        : { montant: diviserArrondi(annuel, PERIODES_PAR_AN[periode]), estime: true };
  }
  return resultat;
};

/**
 * Vrai si la charge récurrente compte dans les charges actives ce jour-là : commencée, ni suspendue,
 * ni arrivée à sa date de fin (une charge résiliée compte jusqu'à la veille de sa date de fin).
 */
export const estActiveLe = (charge: ChargeCalcul, jour: string): boolean =>
  charge.periodicite !== "PONCTUELLE" &&
  charge.statut !== "SUSPENDU" &&
  charge.dateDebut <= jour &&
  (charge.dateFin === null || jour < charge.dateFin);

/** Totaux des charges actives sur chaque période, calculés sur la somme exacte des équivalents annuels. */
export const totaux = (charges: readonly ChargeCalcul[], jour: string): { annuelExact: number; parPeriode: Record<Periode, number> } => {
  const annuelExact = charges.filter((c) => estActiveLe(c, jour)).reduce((somme, c) => somme + equivalentAnnuel(c), 0);
  const parPeriode = {} as Record<Periode, number>;
  for (const periode of PERIODES) parPeriode[periode] = diviserArrondi(annuelExact, PERIODES_PAR_AN[periode]);
  return { annuelExact, parPeriode };
};

// ─── Dates ────────────────────────────────────────────────────────────────────

const versDate = (jour: string) => {
  const [annee, mois, date] = jour.split("-").map(Number) as [number, number, number];
  return { annee, mois, date };
};

const derniereDateDuMois = (annee: number, mois: number) => new Date(Date.UTC(annee, mois, 0)).getUTCDate();

/** Jour « AAAA-MM-JJ » décalé d'un nombre de mois ; le 31 devient le dernier jour d'un mois plus court. */
const ajouterMois = (jour: string, nbMois: number): string => {
  const { annee, mois, date } = versDate(jour);
  const cible = new Date(Date.UTC(annee, mois - 1 + nbMois, 1));
  const dernier = derniereDateDuMois(cible.getUTCFullYear(), cible.getUTCMonth() + 1);
  cible.setUTCDate(Math.min(date, dernier));
  return cible.toISOString().slice(0, 10);
};

const ajouterJours = (jour: string, nbJours: number): string => {
  const { annee, mois, date } = versDate(jour);
  return new Date(Date.UTC(annee, mois - 1, date + nbJours)).toISOString().slice(0, 10);
};

/** Échéance suivante d'une charge récurrente. */
export const echeanceSuivante = (echeance: string, periodicite: Periode): string => {
  switch (periodicite) {
    case "JOUR":
      return ajouterJours(echeance, 1);
    case "SEMAINE":
      return ajouterJours(echeance, 7);
    case "MOIS":
      return ajouterMois(echeance, 1);
    case "ANNEE":
      return ajouterMois(echeance, 12);
  }
};

/** Première échéance égale ou postérieure au jour donné, en partant d'une échéance passée. */
export const rattraperEcheance = (echeance: string, periodicite: Periode, jour: string): string => {
  let suivante = echeance;
  while (suivante < jour) suivante = echeanceSuivante(suivante, periodicite);
  return suivante;
};
