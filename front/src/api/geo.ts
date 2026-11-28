import axios from "axios";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

const api = axios.create({ baseURL: `${API_URL}/api/geo`, withCredentials: true });

// ─── Types ────────────────────────────────────────────────────────────────────

export interface Pays {
  id: string;
  nom: string;
  code: string;
  _count?: { regions: number; villes: number };
}

export interface Region {
  id: string;
  nom: string;
  paysId: string;
  pays?: { id: string; nom: string; code: string };
  _count?: { villes: number };
}

export interface Ville {
  id: string;
  nom: string;
  paysId: string;
  regionId: string | null;
  pays?: { id: string; nom: string; code: string };
  region?: { id: string; nom: string } | null;
  _count?: { quartiers: number };
}

export interface Quartier {
  id: string;
  nom: string;
  villeId: string;
  latitude: number | null;
  longitude: number | null;
  ville?: {
    id: string;
    nom: string;
    region?: { id: string; nom: string } | null;
    pays?: { id: string; nom: string };
  };
}

/** Quartier connu le plus proche d'une position, avec sa ville et son pays. */
export interface QuartierProche extends Quartier {
  ville: Ville & { pays: Pays; region: Region | null };
  distanceKm: number;
}

// ─── Public ───────────────────────────────────────────────────────────────────

export const fetchPays = (): Promise<Pays[]> =>
  api.get<{ data: Pays[] }>("/pays").then((r) => r.data.data);

export const fetchVilles = (paysId: string): Promise<Ville[]> =>
  api.get<{ data: Ville[] }>(`/pays/${paysId}/villes`).then((r) => r.data.data);

export const fetchRegions = (paysId: string): Promise<Region[]> =>
  api.get<{ data: Region[] }>(`/pays/${paysId}/regions`).then((r) => r.data.data);

export const fetchVillesByRegion = (regionId: string): Promise<Ville[]> =>
  api.get<{ data: Ville[] }>(`/regions/${regionId}/villes`).then((r) => r.data.data);

export const fetchQuartiersByVille = (villeId: string): Promise<Quartier[]> =>
  api.get<{ data: Quartier[] }>(`/villes/${villeId}/quartiers`).then((r) => r.data.data);

export const fetchQuartierProche = (lat: number, lng: number): Promise<QuartierProche> =>
  api.get<{ data: QuartierProche }>("/quartiers/proche", { params: { lat, lng } }).then((r) => r.data.data);

// ─── Admin - Pays ─────────────────────────────────────────────────────────────

export const fetchAllPaysAdmin = (): Promise<Pays[]> =>
  api.get<{ data: Pays[] }>("/admin/pays").then((r) => r.data.data);

export const fetchAllRegionsAdmin = (paysId?: string): Promise<Region[]> =>
  api.get<{ data: Region[] }>("/admin/regions", { params: paysId ? { paysId } : undefined }).then((r) => r.data.data);

export const createRegionApi = (data: { nom: string; paysId: string }): Promise<Region> =>
  api.post<{ data: Region }>("/regions", data).then((r) => r.data.data);

export const updateRegionApi = (id: string, data: { nom?: string; paysId?: string }): Promise<Region> =>
  api.put<{ data: Region }>(`/regions/${id}`, data).then((r) => r.data.data);

export const deleteRegionApi = (id: string): Promise<void> =>
  api.delete(`/regions/${id}`).then(() => undefined);

export const createPaysApi = (data: { nom: string; code: string }): Promise<Pays> =>
  api.post<{ data: Pays }>("/pays", data).then((r) => r.data.data);

export const updatePaysApi = (id: string, data: { nom?: string; code?: string }): Promise<Pays> =>
  api.put<{ data: Pays }>(`/pays/${id}`, data).then((r) => r.data.data);

export const deletePaysApi = (id: string): Promise<void> =>
  api.delete(`/pays/${id}`).then(() => undefined);

// ─── Admin - Villes ───────────────────────────────────────────────────────────

export const fetchAllVillesAdmin = (paysId?: string, regionId?: string): Promise<Ville[]> =>
  api
    .get<{ data: Ville[] }>("/admin/villes", { params: { ...(paysId ? { paysId } : {}), ...(regionId ? { regionId } : {}) } })
    .then((r) => r.data.data);

export const createVilleApi = (data: { nom: string; paysId: string; regionId: string }): Promise<Ville> =>
  api.post<{ data: Ville }>("/villes", data).then((r) => r.data.data);

export const updateVilleApi = (id: string, data: { nom?: string; paysId?: string; regionId?: string }): Promise<Ville> =>
  api.put<{ data: Ville }>(`/villes/${id}`, data).then((r) => r.data.data);

export const deleteVilleApi = (id: string): Promise<void> =>
  api.delete(`/villes/${id}`).then(() => undefined);

// ─── Admin - Quartiers ────────────────────────────────────────────────────────

export const fetchAllQuartiersAdmin = (villeId?: string): Promise<Quartier[]> =>
  api
    .get<{ data: Quartier[] }>("/admin/quartiers", { params: villeId ? { villeId } : undefined })
    .then((r) => r.data.data);

export const createQuartierApi = (data: {
  nom: string;
  villeId: string;
  latitude: number | null;
  longitude: number | null;
}): Promise<Quartier> =>
  api.post<{ data: Quartier }>("/quartiers", data).then((r) => r.data.data);

export const updateQuartierApi = (
  id: string,
  data: { nom?: string; villeId?: string; latitude?: number | null; longitude?: number | null }
): Promise<Quartier> =>
  api.put<{ data: Quartier }>(`/quartiers/${id}`, data).then((r) => r.data.data);

export const deleteQuartierApi = (id: string): Promise<void> =>
  api.delete(`/quartiers/${id}`).then(() => undefined);
