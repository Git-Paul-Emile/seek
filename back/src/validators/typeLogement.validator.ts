import { z } from "zod";
import { USAGES_BIEN } from "../types/usage.types.js";

/**
 * Usages ouverts à un type de bien. Accepte un tableau (JSON) ou une liste séparée
 * par des virgules (FormData, qui transporte aussi l'image).
 */
export const usagesTypeLogementSchema = z.preprocess(
  (v) => (typeof v === "string" ? v.split(",").map((u) => u.trim()).filter(Boolean) : v),
  z.array(z.enum(USAGES_BIEN, { error: "Usage inconnu" })).min(1, "Choisissez au moins un usage pour ce type")
);

// Note : le champ "image" n'est plus validé ici.
// Il provient de req.file (Multer) et est traité dans le contrôleur.

export const createTypeLogementSchema = z.object({
  nom:   z.string({ error: "Le nom est requis" }).min(2, "Minimum 2 caractères").max(50),
  ordre: z.coerce.number().int().min(0).optional(), // coerce : supporte les strings FormData
  usages: usagesTypeLogementSchema.optional(),
});

export const updateTypeLogementSchema = z.object({
  nom:   z.string().min(2, "Minimum 2 caractères").max(50).optional(),
  // actif accepte boolean (JSON) ou string "true"/"false" (FormData)
  actif: z.preprocess(
    (v) => (typeof v === "string" ? v === "true" : v),
    z.boolean()
  ).optional(),
  ordre: z.coerce.number().int().min(0).optional(),
  usages: usagesTypeLogementSchema.optional(),
});

export type CreateTypeLogementInput = z.infer<typeof createTypeLogementSchema>;
export type UpdateTypeLogementInput = z.infer<typeof updateTypeLogementSchema>;
