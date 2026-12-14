import { z } from "zod";

export const planAbonnementSchema = z.object({
  nom: z.string().trim().min(2, "Nommez le plan (2 caractères au moins).").max(60),
  description: z.string().trim().max(500).nullable().optional(),
  // SasPay refuse les paiements de moins de 200 XOF.
  prix: z.number().int("Prix en FCFA, sans décimale.").min(200, "200 FCFA au moins (minimum du paiement en ligne).").max(100_000_000),
  dureeJours: z.number().int().min(1, "Une durée d'un jour au moins.").max(3660),
  quotaAnnonces: z.number().int().min(1, "Une annonce au moins.").max(10_000),
  actif: z.boolean().optional(),
  ordre: z.number().int().min(0).optional(),
});

export const planAbonnementModificationSchema = planAbonnementSchema
  .partial()
  .refine((saisie) => Object.keys(saisie).length > 0, "Indiquez au moins un champ à modifier.");

export const listeAbonnementsAdminSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  enCours: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
});
