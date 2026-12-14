import type { Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import { z } from "zod";
import * as AbonnementService from "../services/abonnement.service.js";
import { jsonResponse } from "../utils/responseApi.js";
import { AppError } from "../utils/AppError.js";
import {
  listeAbonnementsAdminSchema,
  planAbonnementModificationSchema,
  planAbonnementSchema,
} from "../validators/abonnement.validator.js";

const valider = <T>(schema: z.ZodType<T>, donnees: unknown): T => {
  const resultat = schema.safeParse(donnees);
  if (!resultat.success) {
    throw new AppError(resultat.error.issues[0]?.message ?? "Données invalides", StatusCodes.BAD_REQUEST);
  }
  return resultat.data;
};

const identifiant = (req: Request): string => {
  const id = req.params.id;
  if (typeof id !== "string" || !z.uuid().safeParse(id).success) throw new AppError("Identifiant invalide", StatusCodes.BAD_REQUEST);
  return id;
};

const proprietaireId = (req: Request): string => {
  if (!req.owner?.id) throw new AppError("Authentification requise", StatusCodes.UNAUTHORIZED);
  return req.owner.id;
};

const repondre = (res: Response, statut: number, message: string, data: unknown) =>
  res.status(statut).json(jsonResponse({ status: "success", message, data }));

export const getPlans = async (_req: Request, res: Response): Promise<void> => {
  repondre(res, StatusCodes.OK, "Plans d'abonnement", await AbonnementService.listerPlansActifs());
};

export const getMonAbonnement = async (req: Request, res: Response): Promise<void> => {
  repondre(res, StatusCodes.OK, "Votre abonnement", await AbonnementService.getMonAbonnement(proprietaireId(req)));
};

export const payerPlan = async (req: Request, res: Response): Promise<void> => {
  const data = await AbonnementService.initierPaiementAbonnement(proprietaireId(req), identifiant(req));
  repondre(res, StatusCodes.CREATED, "Session de paiement créée", data);
};

export const adminGetPlans = async (_req: Request, res: Response): Promise<void> => {
  repondre(res, StatusCodes.OK, "Plans d'abonnement", await AbonnementService.adminListerPlans());
};

export const adminCreerPlan = async (req: Request, res: Response): Promise<void> => {
  const saisie = valider(planAbonnementSchema, req.body);
  repondre(res, StatusCodes.CREATED, "Plan créé", await AbonnementService.adminCreerPlan(saisie));
};

export const adminModifierPlan = async (req: Request, res: Response): Promise<void> => {
  const saisie = valider(planAbonnementModificationSchema, req.body);
  repondre(res, StatusCodes.OK, "Plan mis à jour", await AbonnementService.adminModifierPlan(identifiant(req), saisie));
};

export const adminSupprimerPlan = async (req: Request, res: Response): Promise<void> => {
  const resultat = await AbonnementService.adminSupprimerPlan(identifiant(req));
  repondre(res, StatusCodes.OK, resultat.supprime ? "Plan supprimé" : "Plan déjà vendu : il est désactivé", resultat);
};

export const adminGetAbonnements = async (req: Request, res: Response): Promise<void> => {
  const params = valider(listeAbonnementsAdminSchema, req.query);
  repondre(res, StatusCodes.OK, "Abonnements", await AbonnementService.adminListerAbonnements(params));
};
