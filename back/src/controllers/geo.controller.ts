import type { Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import * as GeoRepository from "../repositories/geo.repository.js";
import { lieuxCache } from "../services/cache.service.js";
import { jsonResponse } from "../utils/responseApi.js";
import { AppError } from "../utils/AppError.js";
import { positionSchema } from "../validators/geo.validator.js";

// ─── Pays (public) ────────────────────────────────────────────────────────────

export const getPays = async (_req: Request, res: Response): Promise<void> => {
  const pays = await GeoRepository.findAllPays();
  res.status(StatusCodes.OK).json(
    jsonResponse({ status: "success", message: "Pays récupérés", data: pays })
  );
};

// ─── Pays (admin) ─────────────────────────────────────────────────────────────

export const getAllPaysAdmin = async (_req: Request, res: Response): Promise<void> => {
  const pays = await GeoRepository.findAllPaysAdmin();
  res.status(StatusCodes.OK).json(
    jsonResponse({ status: "success", message: "Pays récupérés", data: pays })
  );
};

export const createPays = async (req: Request, res: Response): Promise<void> => {
  const { nom, code } = req.body as { nom: string; code: string };
  if (!nom?.trim() || !code?.trim()) throw new AppError("nom et code sont requis", StatusCodes.BAD_REQUEST);
  const pays = await GeoRepository.createPays({ nom: nom.trim(), code: code.trim().toUpperCase() });
  res.status(StatusCodes.CREATED).json(
    jsonResponse({ status: "success", message: "Pays créé", data: pays })
  );
};

export const updatePays = async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const { nom, code } = req.body as { nom?: string; code?: string };
  const data: Record<string, string> = {};
  if (nom?.trim()) data.nom = nom.trim();
  if (code?.trim()) data.code = code.trim().toUpperCase();
  const pays = await GeoRepository.updatePays(req.params.id as string, data);
  res.status(StatusCodes.OK).json(
    jsonResponse({ status: "success", message: "Pays mis à jour", data: pays })
  );
};

export const deletePays = async (req: Request, res: Response): Promise<void> => {
  await GeoRepository.deletePays(req.params.id as string);
  res.status(StatusCodes.OK).json(
    jsonResponse({ status: "success", message: "Pays supprimé", data: null })
  );
};

// ─── Regions ────────────────────────────────────────────────────────────────

export const getRegions = async (req: Request, res: Response): Promise<void> => {
  const regions = await GeoRepository.findRegionsByPays(req.params.paysId as string);
  res.status(StatusCodes.OK).json(
    jsonResponse({ status: "success", message: "Régions récupérées", data: regions })
  );
};

export const getAllRegionsAdmin = async (req: Request, res: Response): Promise<void> => {
  const paysId = req.query.paysId as string | undefined;
  const regions = await GeoRepository.findAllRegionsAdmin(paysId);
  res.status(StatusCodes.OK).json(
    jsonResponse({ status: "success", message: "Régions récupérées", data: regions })
  );
};

export const createRegion = async (req: Request, res: Response): Promise<void> => {
  const { nom, paysId } = req.body as { nom: string; paysId: string };
  if (!nom?.trim() || !paysId) throw new AppError("nom et paysId sont requis", StatusCodes.BAD_REQUEST);
  const region = await GeoRepository.createRegion({ nom: nom.trim(), paysId });
  lieuxCache.clear();
  res.status(StatusCodes.CREATED).json(
    jsonResponse({ status: "success", message: "Région créée", data: region })
  );
};

export const updateRegion = async (req: Request, res: Response): Promise<void> => {
  const { nom, paysId } = req.body as { nom?: string; paysId?: string };
  const data: { nom?: string; paysId?: string } = {};
  if (nom?.trim()) data.nom = nom.trim();
  const regionId = req.params.id as string;
  if (paysId) {
    const regionExistante = await GeoRepository.findRegionById(regionId);
    if (!regionExistante) throw new AppError("Région introuvable.", StatusCodes.NOT_FOUND);
    if (regionExistante.paysId !== paysId) {
      const villesAssociees = await GeoRepository.findAllVillesAdmin(undefined, regionId);
      if (villesAssociees.length > 0) {
        throw new AppError("Déplacez d'abord les villes de cette région avant de changer son pays.", StatusCodes.BAD_REQUEST);
      }
    }
    data.paysId = paysId;
  }
  const region = await GeoRepository.updateRegion(regionId, data);
  lieuxCache.clear();
  res.status(StatusCodes.OK).json(
    jsonResponse({ status: "success", message: "Région mise à jour", data: region })
  );
};

export const deleteRegion = async (req: Request, res: Response): Promise<void> => {
  await GeoRepository.deleteRegion(req.params.id as string);
  lieuxCache.clear();
  res.status(StatusCodes.OK).json(
    jsonResponse({ status: "success", message: "Région supprimée", data: null })
  );
};

// ─── Villes (public) ─────────────────────────────────────────────────────────

export const getVilles = async (req: Request, res: Response): Promise<void> => {
  const villes = await GeoRepository.findVillesByPays(req.params.paysId as string);
  res.status(StatusCodes.OK).json(
    jsonResponse({ status: "success", message: "Villes récupérées", data: villes })
  );
};

export const getVillesByRegion = async (req: Request, res: Response): Promise<void> => {
  const villes = await GeoRepository.findVillesByRegion(req.params.regionId as string);
  res.status(StatusCodes.OK).json(
    jsonResponse({ status: "success", message: "Villes récupérées", data: villes })
  );
};

// ─── Villes (admin) ───────────────────────────────────────────────────────────

export const getAllVillesAdmin = async (req: Request, res: Response): Promise<void> => {
  const paysId = req.query.paysId as string | undefined;
  const regionId = req.query.regionId as string | undefined;
  const villes = await GeoRepository.findAllVillesAdmin(paysId, regionId);
  res.status(StatusCodes.OK).json(
    jsonResponse({ status: "success", message: "Villes récupérées", data: villes })
  );
};

export const createVille = async (req: Request, res: Response): Promise<void> => {
  const { nom, paysId, regionId } = req.body as { nom: string; paysId: string; regionId: string };
  if (!nom?.trim() || !paysId || !regionId) throw new AppError("nom, paysId et regionId sont requis", StatusCodes.BAD_REQUEST);
  const region = await GeoRepository.findRegionById(regionId);
  if (!region || region.paysId !== paysId) throw new AppError("La région choisie ne correspond pas au pays.", StatusCodes.BAD_REQUEST);
  const ville = await GeoRepository.createVille({ nom: nom.trim(), paysId, regionId });
  lieuxCache.clear();
  res.status(StatusCodes.CREATED).json(
    jsonResponse({ status: "success", message: "Ville créée", data: ville })
  );
};

export const updateVille = async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const { nom, paysId, regionId } = req.body as { nom?: string; paysId?: string; regionId?: string };
  const data: { nom?: string; paysId?: string; regionId?: string } = {};
  if (nom?.trim()) data.nom = nom.trim();
  if (paysId || regionId) {
    const villeActuelle = await GeoRepository.findVilleById(id as string);
    const paysCible = paysId ?? villeActuelle?.paysId;
    const regionIdCible = regionId ?? villeActuelle?.regionId;
    const region = regionIdCible ? await GeoRepository.findRegionById(regionIdCible) : null;
    if (!region || !paysCible || !regionIdCible || region.paysId !== paysCible) {
      throw new AppError("La région choisie ne correspond pas au pays.", StatusCodes.BAD_REQUEST);
    }
    data.paysId = paysCible;
    data.regionId = regionIdCible;
  }
  const ville = await GeoRepository.updateVille(req.params.id as string, data);
  lieuxCache.clear();
  res.status(StatusCodes.OK).json(
    jsonResponse({ status: "success", message: "Ville mise à jour", data: ville })
  );
};

export const deleteVille = async (req: Request, res: Response): Promise<void> => {
  await GeoRepository.deleteVille(req.params.id as string);
  lieuxCache.clear();
  res.status(StatusCodes.OK).json(
    jsonResponse({ status: "success", message: "Ville supprimée", data: null })
  );
};

// ─── Quartiers (public) ───────────────────────────────────────────────────────

export const getQuartiersByVille = async (req: Request, res: Response): Promise<void> => {
  const quartiers = await GeoRepository.findQuartiersByVille(req.params.villeId as string);
  res.status(StatusCodes.OK).json(
    jsonResponse({ status: "success", message: "Quartiers récupérés", data: quartiers })
  );
};

export const getQuartierProche = async (req: Request, res: Response): Promise<void> => {
  const parsed = positionSchema.safeParse(req.query);
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message ?? "Position invalide", StatusCodes.BAD_REQUEST);
  }
  const quartier = await GeoRepository.findQuartierLePlusProche(parsed.data.lat, parsed.data.lng);
  if (!quartier) {
    throw new AppError("Aucun quartier connu près de votre position.", StatusCodes.NOT_FOUND);
  }
  res.status(StatusCodes.OK).json(
    jsonResponse({ status: "success", message: "Quartier le plus proche récupéré", data: quartier })
  );
};

// ─── Quartiers (admin) ────────────────────────────────────────────────────────

export const getAllQuartiersAdmin = async (req: Request, res: Response): Promise<void> => {
  const villeId = req.query.villeId as string | undefined;
  const quartiers = await GeoRepository.findAllQuartiersAdmin(villeId);
  res.status(StatusCodes.OK).json(
    jsonResponse({ status: "success", message: "Quartiers récupérés", data: quartiers })
  );
};

export const createQuartier = async (req: Request, res: Response): Promise<void> => {
  const { nom, villeId, latitude, longitude } = req.body as {
    nom: string;
    villeId: string;
    latitude: number | null;
    longitude: number | null;
  };
  if (!nom?.trim() || !villeId) throw new AppError("nom et villeId sont requis", StatusCodes.BAD_REQUEST);
  if ((latitude == null) !== (longitude == null)) throw new AppError("Indiquez les deux coordonnées GPS ou laissez-les vides.", StatusCodes.BAD_REQUEST);
  if (latitude != null && (!Number.isFinite(Number(latitude)) || Number(latitude) < -90 || Number(latitude) > 90)) {
    throw new AppError("latitude invalide", StatusCodes.BAD_REQUEST);
  }
  if (longitude != null && (!Number.isFinite(Number(longitude)) || Number(longitude) < -180 || Number(longitude) > 180)) {
    throw new AppError("longitude invalide", StatusCodes.BAD_REQUEST);
  }
  const quartier = await GeoRepository.createQuartier({
    nom: nom.trim(),
    villeId,
    latitude: latitude == null ? null : Number(latitude),
    longitude: longitude == null ? null : Number(longitude),
  });
  lieuxCache.clear();
  res.status(StatusCodes.CREATED).json(
    jsonResponse({ status: "success", message: "Quartier créé", data: quartier })
  );
};

export const updateQuartier = async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const { nom, villeId, latitude, longitude } = req.body as {
    nom?: string;
    villeId?: string;
    latitude?: number | null;
    longitude?: number | null;
  };
  const data: { nom?: string; villeId?: string; latitude?: number | null; longitude?: number | null } = {};
  if (nom?.trim()) data.nom = nom.trim();
  if (villeId) data.villeId = villeId;
  if ((latitude === undefined) !== (longitude === undefined)) {
    throw new AppError("Indiquez les deux coordonnées GPS ou laissez-les vides.", StatusCodes.BAD_REQUEST);
  }
  if (latitude !== undefined) data.latitude = latitude == null ? null : Number(latitude);
  if (longitude !== undefined) data.longitude = longitude == null ? null : Number(longitude);
  const nouvelleLatitude = data.latitude;
  const nouvelleLongitude = data.longitude;
  if ((nouvelleLatitude === null && nouvelleLongitude !== undefined && nouvelleLongitude !== null) ||
      (nouvelleLongitude === null && nouvelleLatitude !== undefined && nouvelleLatitude !== null)) {
    throw new AppError("Indiquez les deux coordonnées GPS ou laissez-les vides.", StatusCodes.BAD_REQUEST);
  }
  if (nouvelleLatitude != null && (!Number.isFinite(nouvelleLatitude) || nouvelleLatitude < -90 || nouvelleLatitude > 90)) {
    throw new AppError("latitude invalide", StatusCodes.BAD_REQUEST);
  }
  if (nouvelleLongitude != null && (!Number.isFinite(nouvelleLongitude) || nouvelleLongitude < -180 || nouvelleLongitude > 180)) {
    throw new AppError("longitude invalide", StatusCodes.BAD_REQUEST);
  }
  const quartier = await GeoRepository.updateQuartier(req.params.id as string, data);
  lieuxCache.clear();
  res.status(StatusCodes.OK).json(
    jsonResponse({ status: "success", message: "Quartier mis à jour", data: quartier })
  );
};

export const deleteQuartier = async (req: Request, res: Response): Promise<void> => {
  await GeoRepository.deleteQuartier(req.params.id as string);
  lieuxCache.clear();
  res.status(StatusCodes.OK).json(
    jsonResponse({ status: "success", message: "Quartier supprimé", data: null })
  );
};
