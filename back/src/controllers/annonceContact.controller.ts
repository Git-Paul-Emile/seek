import type { Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import { z } from "zod";
import { envoyerDemandeContactAnnonce } from "../services/annonceContact.service.js";
import { jsonResponse } from "../utils/responseApi.js";

const demandeContactSchema = z.object({
  nom: z.string().trim().min(2).max(100),
  telephone: z.string().trim().min(7).max(24).regex(/^[+\d()\s.-]+$/),
  email: z.union([z.string().trim().email().max(254), z.literal("")]).optional(),
  message: z.string().trim().min(10).max(2000),
}).strict();

export const creerDemandeContact = async (req: Request, res: Response): Promise<void> => {
  const parsed = demandeContactSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(StatusCodes.BAD_REQUEST).json(
      jsonResponse({ status: "fail", message: "Vérifiez votre nom, téléphone, e-mail et message." }),
    );
    return;
  }

  await envoyerDemandeContactAnnonce(req.params.id as string, {
    ...parsed.data,
    email: parsed.data.email || undefined,
  });
  res.status(StatusCodes.CREATED).json(
    jsonResponse({ status: "success", message: "Votre demande a été transmise au propriétaire." }),
  );
};
