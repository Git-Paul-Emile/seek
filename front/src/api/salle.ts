import axios from "axios";
import { ownerApiClient } from "./ownerApiClient";

// Espaces événementiels : fiche publique de la salle et gestion par le propriétaire (tarifs, disponibilité).
// Seek n'enregistre aucune réservation : le visiteur contacte le propriétaire.

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

const api = axios.create({ baseURL: `${API_URL}/api/salles` });

// ─── Types ────────────────────────────────────────────────────────────────────

export type ModeTarifSalle = "FORFAIT" | "HEURE";
export type StatutDisponibiliteSalle = "DISPONIBLE" | "RESERVEE" | "EN_MAINTENANCE";

/** Heures en minutes depuis minuit, heure locale de la plateforme ; une fin plus petite que le début finit le lendemain. */
export interface TarifSalle {
  id: string;
  libelle: string;
  mode: ModeTarifSalle;
  montant: number;
  heureDebut: number;
  heureFin: number;
  dureeMinHeures: number | null;
  ordre: number;
}

export type TarifSalleSaisie = Omit<TarifSalle, "id" | "ordre"> & { id?: string };

/** Réservée ou en maintenance : disponibleLe (« AAAA-MM-JJ ») est le jour où la salle redevient disponible. */
export type DisponibiliteSalle =
  | { statut: "DISPONIBLE"; disponibleLe?: null }
  | { statut: "RESERVEE" | "EN_MAINTENANCE"; disponibleLe: string };

export interface Salle {
  fuseauHoraire: string;
  capaciteAccueil: number | null;
  disponibilite: { statut: StatutDisponibiliteSalle; disponibleLe: string | null };
  tarifs: TarifSalle[];
}

// ─── Public ───────────────────────────────────────────────────────────────────

export const getSalleApi = (bienId: string): Promise<Salle> => api.get(`/${bienId}`).then((r) => r.data.data);

// ─── Propriétaire ─────────────────────────────────────────────────────────────

const proprietaire = (chemin: string) => `/api/salles/proprietaire${chemin}`;

export const getGestionSalleApi = (bienId: string): Promise<Salle> =>
  ownerApiClient.get(proprietaire(`/${bienId}`)).then((r) => r.data.data);

export const enregistrerTarifsSalleApi = (bienId: string, tarifs: TarifSalleSaisie[]): Promise<TarifSalle[]> =>
  ownerApiClient.put(proprietaire(`/${bienId}/tarifs`), { tarifs }).then((r) => r.data.data);

export const enregistrerDisponibiliteSalleApi = (bienId: string, disponibilite: DisponibiliteSalle): Promise<Salle> =>
  ownerApiClient.put(proprietaire(`/${bienId}/disponibilite`), disponibilite).then((r) => r.data.data);
