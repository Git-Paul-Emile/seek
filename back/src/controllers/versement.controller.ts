import type { Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import { z } from "zod";
import * as VersementService from "../services/versementLoyer.service.js";
import * as CompteService from "../services/compteVersement.service.js";
import { jsonResponse } from "../utils/responseApi.js";
import { AppError } from "../utils/AppError.js";

const valider = <T>(schema: z.ZodType<T, unknown>, donnees: unknown): T => {
  const resultat = schema.safeParse(donnees);
  if (!resultat.success) throw new AppError(resultat.error.issues[0]?.message ?? "Données invalides", StatusCodes.BAD_REQUEST);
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

const pagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const demandeCodeSchema = z.object({
  reseau: z.string().trim().min(1, "Choisissez un réseau Mobile Money.").max(40),
  numero: z.string().trim().min(6, "Indiquez votre numéro.").max(20),
});

const confirmationSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, "Le code a 6 chiffres.") });

const listeAdminSchema = pagination.extend({ statut: z.enum(["A_VERSER", "EN_COURS", "VERSE", "ECHEC"]).optional() });

// ─── Propriétaire ─────────────────────────────────────────────────────────────

export const getReseaux = async (_req: Request, res: Response): Promise<void> => {
  repondre(res, StatusCodes.OK, "Réseaux Mobile Money", await CompteService.listerReseaux());
};

export const getMonCompte = async (req: Request, res: Response): Promise<void> => {
  repondre(res, StatusCodes.OK, "Numéro de réception des loyers", await CompteService.getMonCompteVersement(proprietaireId(req)));
};

export const demanderCode = async (req: Request, res: Response): Promise<void> => {
  const resultat = await CompteService.demanderCodeVerification(proprietaireId(req), valider(demandeCodeSchema, req.body));
  repondre(res, StatusCodes.OK, "Code envoyé par SMS", resultat);
};

export const confirmerCode = async (req: Request, res: Response): Promise<void> => {
  const { code } = valider(confirmationSchema, req.body);
  repondre(res, StatusCodes.OK, "Numéro de réception enregistré", await CompteService.confirmerCodeVerification(proprietaireId(req), code));
};

export const getMesVersements = async (req: Request, res: Response): Promise<void> => {
  const { page, limit } = valider(pagination, req.query);
  repondre(res, StatusCodes.OK, "Vos versements", await VersementService.listerMesVersements(proprietaireId(req), page, limit));
};

// ─── Administration ───────────────────────────────────────────────────────────

export const adminGetVersements = async (req: Request, res: Response): Promise<void> => {
  repondre(res, StatusCodes.OK, "Versements des loyers", await VersementService.listerVersementsAdmin(valider(listeAdminSchema, req.query)));
};

export const adminGetResume = async (_req: Request, res: Response): Promise<void> => {
  repondre(res, StatusCodes.OK, "Résumé des versements", await VersementService.getResumeVersementsAdmin());
};

export const adminRelancer = async (req: Request, res: Response): Promise<void> => {
  repondre(res, StatusCodes.OK, "Versement relancé", await VersementService.relancerVersement(identifiant(req)));
};
