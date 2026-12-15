import axios from "axios";

// Charges de la plateforme (administration) : services payants et dépenses ponctuelles de Seek.
// Montants en FCFA entiers. Les jours sont des chaînes « AAAA-MM-JJ ».

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

const api = axios.create({ baseURL: `${API_URL}/api/charges`, withCredentials: true });

export type Periode = "JOUR" | "SEMAINE" | "MOIS" | "ANNEE";
export type PeriodiciteCharge = Periode | "PONCTUELLE";
export type StatutCharge = "ACTIF" | "SUSPENDU" | "RESILIE";

/** Montant d'une période : saisi par l'admin (estime = false) ou déduit par conversion (estime = true). */
export interface MontantPeriode {
  montant: number;
  estime: boolean;
}

export interface CategorieCharge {
  id: string;
  nom: string;
  ordre: number;
  _count: { charges: number };
}

export interface Charge {
  id: string;
  nom: string;
  description: string | null;
  categorie: { id: string; nom: string };
  fournisseur: string;
  montant: number;
  periodicite: PeriodiciteCharge;
  dateDebut: string;
  prochaineEcheance: string | null;
  dateFin: string | null;
  statut: StatutCharge;
  /** Comptée aujourd'hui dans les charges actives. */
  estActive: boolean;
  /** Vide pour une dépense ponctuelle. */
  equivalents: Record<Periode, MontantPeriode> | null;
  joursAvantEcheance: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface EtatHistorise {
  nom: string;
  description: string | null;
  categorie: string;
  fournisseur: string;
  montant: number;
  periodicite: PeriodiciteCharge;
  dateDebut: string;
  prochaineEcheance: string | null;
  dateFin: string | null;
  statut: StatutCharge;
}

export interface EvenementHistorique {
  id: string;
  action: "CREATION" | "MODIFICATION" | "RESILIATION";
  adminEmail: string | null;
  avant: EtatHistorise | null;
  apres: EtatHistorise;
  createdAt: string;
}

export interface ChargeDetail extends Charge {
  historique: EvenementHistorique[];
}

export interface ChargeSaisie {
  nom: string;
  description: string | null;
  categorieId: string;
  fournisseur: string;
  montant: number;
  periodicite: PeriodiciteCharge;
  dateDebut: string;
  prochaineEcheance: string | null;
  statut: StatutCharge;
  dateFin: string | null;
}

export interface ResumeCharges {
  aujourdhui: string;
  convention: string;
  /** Totaux des charges actives, estimés à partir de leur équivalent annuel exact. */
  totauxEstimes: Record<Periode, number>;
  servicesActifs: number;
  repartition: { categorie: { id: string; nom: string }; nombre: number; mensuel: number; partPourMille: number }[];
  prochainesEcheances: { horizonJours: number; nombre: number; charges: Charge[] };
  /** Montants réels saisis. */
  ponctuelles: { moisEnCours: number; anneeEnCours: number; nombreAnnee: number };
  /** Frais d'envoi des loyers payés par Seek : montants réels, et estimation mensuelle comptée dans les totaux. */
  fraisVersements: { moisEnCours: number; anneeEnCours: number; estimationMensuelle: number };
}

export interface FiltresCharges {
  statut?: StatutCharge;
  categorieId?: string;
  ponctuelle?: boolean;
  recherche?: string;
}

const donnees = <T>(r: { data: { data: T } }) => r.data.data;

export const getChargesApi = (filtres: FiltresCharges): Promise<Charge[]> => api.get("/", { params: filtres }).then(donnees<Charge[]>);
export const getResumeChargesApi = (): Promise<ResumeCharges> => api.get("/resume").then(donnees<ResumeCharges>);
export const getChargeApi = (id: string): Promise<ChargeDetail> => api.get(`/${id}`).then(donnees<ChargeDetail>);
export const creerChargeApi = (saisie: ChargeSaisie): Promise<Charge> => api.post("/", saisie).then(donnees<Charge>);
export const modifierChargeApi = (id: string, saisie: ChargeSaisie): Promise<Charge> => api.put(`/${id}`, saisie).then(donnees<Charge>);
export const resilierChargeApi = (id: string, dateFin: string): Promise<Charge> =>
  api.post(`/${id}/resilier`, { dateFin }).then(donnees<Charge>);

export const getCategoriesChargesApi = (): Promise<CategorieCharge[]> => api.get("/categories").then(donnees<CategorieCharge[]>);
export const creerCategorieChargeApi = (saisie: { nom: string; ordre?: number }): Promise<CategorieCharge> =>
  api.post("/categories", saisie).then(donnees<CategorieCharge>);
export const modifierCategorieChargeApi = (id: string, saisie: { nom: string; ordre?: number }): Promise<CategorieCharge> =>
  api.put(`/categories/${id}`, saisie).then(donnees<CategorieCharge>);
export const supprimerCategorieChargeApi = (id: string): Promise<null> => api.delete(`/categories/${id}`).then(donnees<null>);
