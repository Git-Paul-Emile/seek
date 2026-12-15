import type { Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import { z } from "zod";
import { jsonResponse } from "../utils/responseApi.js";
import * as ConfigService from "../services/configMonetisation.service.js";

// ─── Config ───────────────────────────────────────────────────────────────────

export const getConfigHandler = async (req: Request, res: Response) => {
  const config = await ConfigService.getConfig();
  res.status(StatusCodes.OK).json(
    jsonResponse({ status: "success", message: "Configuration récupérée", data: config })
  );
};

const updateConfigSchema = z.object({
  miseEnAvantActive: z.boolean({ error: "miseEnAvantActive doit valoir true ou false" }),
  abonnementsActifs: z.boolean({ error: "abonnementsActifs doit valoir true ou false" }),
  quotaAnnoncesGratuites: z
    .number({ error: "Indiquez le nombre d'annonces gratuites" })
    .int()
    .min(0, "Zéro annonce gratuite au minimum")
    .max(1000),
  versementsAutomatiques: z.boolean({ error: "versementsAutomatiques doit valoir true ou false" }),
});

export const updateConfigHandler = async (req: Request, res: Response) => {
  const parsed = updateConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(StatusCodes.BAD_REQUEST).json(
      jsonResponse({ status: "fail", message: parsed.error.issues[0]?.message ?? "Données invalides", data: null })
    );
    return;
  }
  const config = await ConfigService.updateConfig(parsed.data);
  res.status(StatusCodes.OK).json(
    jsonResponse({ status: "success", message: "Configuration mise à jour", data: config })
  );
};
