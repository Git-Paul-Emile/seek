import type { Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import { z } from "zod";
import * as SalleService from "../services/salle.service.js";
import { jsonResponse } from "../utils/responseApi.js";
import { AppError } from "../utils/AppError.js";
import { disponibiliteSalleSchema, tarifsSalleSchema } from "../validators/salle.validator.js";

/** Valide une entrée et lève une erreur 400 lisible sur le premier problème. */
const valider = <T>(schema: z.ZodType<T>, donnees: unknown): T => {
  const resultat = schema.safeParse(donnees);
  if (!resultat.success) {
    throw new AppError(resultat.error.issues[0]?.message ?? "Données invalides", StatusCodes.BAD_REQUEST);
  }
  return resultat.data;
};

const parametre = (req: Request, nom: string): string => {
  const valeur = req.params[nom];
  if (typeof valeur !== "string" || !z.uuid().safeParse(valeur).success) {
    throw new AppError("Identifiant invalide", StatusCodes.BAD_REQUEST);
  }
  return valeur;
};

const proprietaireId = (req: Request): string => {
  if (!req.owner?.id) throw new AppError("Authentification requise", StatusCodes.UNAUTHORIZED);
  return req.owner.id;
};

const repondre = (res: Response, statut: number, message: string, data: unknown) =>
  res.status(statut).json(jsonResponse({ status: "success", message, data }));

// ─── Propriétaire ─────────────────────────────────────────────────────────────

export const getGestionSalle = async (req: Request, res: Response): Promise<void> => {
  const data = await SalleService.getGestionSalle(parametre(req, "bienId"), proprietaireId(req));
  repondre(res, StatusCodes.OK, "Salle récupérée", data);
};

export const enregistrerTarifs = async (req: Request, res: Response): Promise<void> => {
  const { tarifs } = valider(tarifsSalleSchema, req.body);
  const data = await SalleService.enregistrerTarifs(parametre(req, "bienId"), proprietaireId(req), tarifs);
  repondre(res, StatusCodes.OK, "Tarifs enregistrés", data);
};

export const enregistrerDisponibilite = async (req: Request, res: Response): Promise<void> => {
  const saisie = valider(disponibiliteSalleSchema, req.body);
  const data = await SalleService.enregistrerDisponibilite(parametre(req, "bienId"), proprietaireId(req), saisie);
  repondre(res, StatusCodes.OK, "Disponibilité enregistrée", data);
};

// ─── Public ───────────────────────────────────────────────────────────────────

export const getSallePublique = async (req: Request, res: Response): Promise<void> => {
  const data = await SalleService.getSallePublique(parametre(req, "bienId"));
  repondre(res, StatusCodes.OK, "Salle récupérée", data);
};
