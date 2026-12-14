import type { Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import { z } from "zod";
import * as ChargeService from "../services/charge.service.js";
import { jsonResponse } from "../utils/responseApi.js";
import { AppError } from "../utils/AppError.js";
import {
  categorieChargeSchema,
  chargeSchema,
  listeChargesSchema,
  resiliationChargeSchema,
} from "../validators/charge.validator.js";

const valider = <T>(schema: z.ZodType<T, unknown>, donnees: unknown): T => {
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

const admin = (req: Request): ChargeService.AdminActeur => {
  if (!req.admin?.id) throw new AppError("Authentification requise", StatusCodes.UNAUTHORIZED);
  return { id: req.admin.id, email: req.admin.email };
};

const repondre = (res: Response, statut: number, message: string, data: unknown) =>
  res.status(statut).json(jsonResponse({ status: "success", message, data }));

// ─── Charges ──────────────────────────────────────────────────────────────────

export const getCharges = async (req: Request, res: Response): Promise<void> => {
  repondre(res, StatusCodes.OK, "Charges", await ChargeService.listerCharges(valider(listeChargesSchema, req.query)));
};

export const getResume = async (_req: Request, res: Response): Promise<void> => {
  repondre(res, StatusCodes.OK, "Résumé des charges", await ChargeService.getResumeCharges());
};

export const getCharge = async (req: Request, res: Response): Promise<void> => {
  repondre(res, StatusCodes.OK, "Charge", await ChargeService.getCharge(identifiant(req)));
};

export const creerCharge = async (req: Request, res: Response): Promise<void> => {
  const charge = await ChargeService.creerCharge(valider(chargeSchema, req.body), admin(req));
  repondre(res, StatusCodes.CREATED, "Charge enregistrée", charge);
};

export const modifierCharge = async (req: Request, res: Response): Promise<void> => {
  const charge = await ChargeService.modifierCharge(identifiant(req), valider(chargeSchema, req.body), admin(req));
  repondre(res, StatusCodes.OK, "Charge modifiée", charge);
};

export const resilierCharge = async (req: Request, res: Response): Promise<void> => {
  const { dateFin } = valider(resiliationChargeSchema, req.body);
  repondre(res, StatusCodes.OK, "Charge résiliée", await ChargeService.resilierCharge(identifiant(req), dateFin, admin(req)));
};

// ─── Catégories ───────────────────────────────────────────────────────────────

export const getCategories = async (_req: Request, res: Response): Promise<void> => {
  repondre(res, StatusCodes.OK, "Catégories de charges", await ChargeService.listerCategories());
};

export const creerCategorie = async (req: Request, res: Response): Promise<void> => {
  repondre(res, StatusCodes.CREATED, "Catégorie créée", await ChargeService.creerCategorie(valider(categorieChargeSchema, req.body)));
};

export const modifierCategorie = async (req: Request, res: Response): Promise<void> => {
  const categorie = await ChargeService.modifierCategorie(identifiant(req), valider(categorieChargeSchema, req.body));
  repondre(res, StatusCodes.OK, "Catégorie modifiée", categorie);
};

export const supprimerCategorie = async (req: Request, res: Response): Promise<void> => {
  await ChargeService.supprimerCategorie(identifiant(req));
  repondre(res, StatusCodes.OK, "Catégorie supprimée", null);
};
