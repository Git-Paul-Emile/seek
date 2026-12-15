import axios from "axios";
import { ownerApiClient } from "./ownerApiClient";

// Versement des loyers aux propriétaires : Seek encaisse le loyer puis l'envoie sur le numéro
// Mobile Money vérifié du propriétaire. Les frais d'envoi sont payés par Seek.

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

const admin = axios.create({ baseURL: `${API_URL}/api/versements/admin`, withCredentials: true });
const proprietaire = (chemin: string) => `/api/versements${chemin}`;

export type StatutVersement = "A_VERSER" | "EN_COURS" | "VERSE" | "ECHEC";

export interface ReseauMobileMoney {
  code: string;
  name: string;
}

export interface CompteVersement {
  reseau: string;
  reseauNom: string;
  pays: string;
  numero: string;
  verifieLe: string;
}

export interface MonCompteVersement {
  compte: CompteVersement | null;
  verificationEnCours: { reseauNom: string; numero: string; expireLe: string; envoyeLe: string } | null;
}

export interface Versement {
  id: string;
  montant: number;
  devise: string;
  statut: StatutVersement;
  reseau: string | null;
  numero: string | null;
  verseLe: string | null;
  montantRecu: number | null;
  createdAt: string;
  echeanceIds: string[];
  bienId: string | null;
}

export interface VersementAdmin extends Versement {
  tentatives: number;
  derniereErreur: string | null;
  envoyeLe: string | null;
  fraisSeek: number | null;
  proprietaire: { id: string; prenom: string; nom: string; telephone: string };
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ResumeVersements {
  versementsAutomatiques: boolean;
  prestataireConfigure: boolean;
  aVerser: { nombre: number; montant: number };
  enCours: { nombre: number; montant: number };
  echecs: { nombre: number; montant: number };
  verseCeMois: { nombre: number; montant: number };
  frais: { moisEnCours: number; anneeEnCours: number; estimationMensuelle: number };
}

const donnees = <T>(r: { data: { data: T } }) => r.data.data;

// ─── Propriétaire ─────────────────────────────────────────────────────────────

export const getReseauxApi = (): Promise<ReseauMobileMoney[]> => ownerApiClient.get(proprietaire("/reseaux")).then(donnees<ReseauMobileMoney[]>);
export const getMonCompteVersementApi = (): Promise<MonCompteVersement> =>
  ownerApiClient.get(proprietaire("/compte")).then(donnees<MonCompteVersement>);
export const demanderCodeVersementApi = (saisie: { reseau: string; numero: string }): Promise<{ numero: string; reseauNom: string; expireLe: string }> =>
  ownerApiClient.post(proprietaire("/compte/code"), saisie).then(donnees<{ numero: string; reseauNom: string; expireLe: string }>);
export const confirmerCodeVersementApi = (code: string): Promise<CompteVersement> =>
  ownerApiClient.post(proprietaire("/compte/confirmer"), { code }).then(donnees<CompteVersement>);
export const getMesVersementsApi = (page: number): Promise<{ versements: Versement[]; pagination: Pagination }> =>
  ownerApiClient.get(proprietaire("/moi"), { params: { page, limit: 20 } }).then(donnees<{ versements: Versement[]; pagination: Pagination }>);

// ─── Administration ───────────────────────────────────────────────────────────

export const adminGetVersementsApi = (params: { statut?: StatutVersement; page: number }): Promise<{ versements: VersementAdmin[]; pagination: Pagination }> =>
  admin.get("/", { params: { ...params, limit: 20 } }).then(donnees<{ versements: VersementAdmin[]; pagination: Pagination }>);
export const adminGetResumeVersementsApi = (): Promise<ResumeVersements> => admin.get("/resume").then(donnees<ResumeVersements>);
export const adminRelancerVersementApi = (id: string): Promise<{ resultat: string }> =>
  admin.post(`/${id}/relancer`).then(donnees<{ resultat: string }>);
