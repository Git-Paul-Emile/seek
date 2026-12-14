import type { Periode, PeriodiciteCharge, StatutCharge } from "@/api/charge";
import type { StatusTone } from "@/components/ui/StatusBadge";

// Libellés du module Charges.

export const PERIODES: Periode[] = ["JOUR", "SEMAINE", "MOIS", "ANNEE"];

/** Choix de périodicité dans le formulaire (la dépense ponctuelle a sa propre case). */
export const LIBELLE_PERIODICITE: Record<PeriodiciteCharge, string> = {
  JOUR: "Journalier",
  SEMAINE: "Hebdomadaire",
  MOIS: "Mensuel",
  ANNEE: "Annuel",
  PONCTUELLE: "Ponctuelle",
};

/** « par mois », pour un montant. */
export const PAR_PERIODE: Record<Periode, string> = { JOUR: "par jour", SEMAINE: "par semaine", MOIS: "par mois", ANNEE: "par an" };

export const LIBELLE_PERIODE: Record<Periode, string> = { JOUR: "Jour", SEMAINE: "Semaine", MOIS: "Mois", ANNEE: "Année" };

export const STATUT_CHARGE: Record<StatutCharge, { label: string; tone: StatusTone }> = {
  ACTIF: { label: "Actif", tone: "positif" },
  SUSPENDU: { label: "Suspendu", tone: "attente" },
  RESILIE: { label: "Résilié", tone: "neutre" },
};

/** « aujourd'hui », « demain », « dans 5 jours », « il y a 2 jours ». */
export const libelleDelai = (jours: number): string => {
  if (jours === 0) return "aujourd'hui";
  if (jours === 1) return "demain";
  if (jours > 1) return `dans ${jours} jours`;
  return jours === -1 ? "hier" : `il y a ${-jours} jours`;
};
