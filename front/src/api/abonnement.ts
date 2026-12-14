import axios from "axios";
import { ownerApiClient } from "./ownerApiClient";

// Abonnements propriétaires : chaque plan relève le nombre d'annonces actives (en attente ou publiées).

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

const admin = axios.create({ baseURL: `${API_URL}/api/abonnements/admin`, withCredentials: true });

export interface PlanAbonnement {
  id: string;
  nom: string;
  description: string | null;
  prix: number;
  dureeJours: number;
  quotaAnnonces: number;
  ordre: number;
}

export interface PlanAbonnementAdmin extends PlanAbonnement {
  actif: boolean;
  _count: { abonnements: number };
}

export type PlanAbonnementSaisie = Omit<PlanAbonnement, "id" | "ordre"> & { actif?: boolean; ordre?: number };

export interface AbonnementHistorique {
  id: string;
  planNom: string;
  quotaAnnonces: number;
  prix: number;
  dateDebut: string;
  dateFin: string;
  transactionId: string;
}

export interface MonAbonnement {
  /** false : les abonnements sont coupés par l'admin, aucun quota ne s'applique. */
  abonnementsActifs: boolean;
  quota: number | null;
  utilisees: number;
  quotaGratuit: number;
  abonnementEnCours: { planNom: string; quotaAnnonces: number; dateFin: string } | null;
  plans: PlanAbonnement[];
  historique: AbonnementHistorique[];
  paiementDisponible: boolean;
}

export interface AbonnementAdmin extends AbonnementHistorique {
  proprietaire: { id: string; prenom: string; nom: string; telephone: string };
}

export const getMonAbonnementApi = (): Promise<MonAbonnement> =>
  ownerApiClient.get("/api/abonnements/moi").then((r) => r.data.data);

export const payerPlanApi = (planId: string): Promise<{ transactionId: string; checkoutUrl: string }> =>
  ownerApiClient.post(`/api/abonnements/plans/${planId}/payer`).then((r) => r.data.data);

export const adminGetPlansApi = (): Promise<PlanAbonnementAdmin[]> => admin.get("/plans").then((r) => r.data.data);

export const adminCreerPlanApi = (saisie: PlanAbonnementSaisie): Promise<PlanAbonnementAdmin> =>
  admin.post("/plans", saisie).then((r) => r.data.data);

export const adminModifierPlanApi = (id: string, saisie: Partial<PlanAbonnementSaisie>): Promise<PlanAbonnementAdmin> =>
  admin.put(`/plans/${id}`, saisie).then((r) => r.data.data);

export const adminSupprimerPlanApi = (id: string): Promise<{ supprime: boolean; desactive: boolean }> =>
  admin.delete(`/plans/${id}`).then((r) => r.data.data);

export const adminGetAbonnementsApi = (params: { page: number; limit: number; enCours?: boolean }): Promise<{ items: AbonnementAdmin[]; total: number; page: number; limit: number }> =>
  admin.get("/abonnements", { params: { ...params, enCours: params.enCours ? "true" : undefined } }).then((r) => r.data.data);
