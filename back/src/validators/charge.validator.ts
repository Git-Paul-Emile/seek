import { z } from "zod";
import { estJourValide } from "../utils/fuseauHoraire.js";

const jour = (message: string) =>
  z.string({ error: message }).refine(estJourValide, "Date invalide (format AAAA-MM-JJ).");

const texteFacultatif = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null));

/**
 * Une charge saisie par l'admin. Les règles croisées sont aussi garanties par la base (contrainte Charge_regles).
 * Dépense ponctuelle : dateDebut est la date de la dépense, sans échéance ni résiliation.
 */
export const chargeSchema = z
  .object({
    nom: z.string().trim().min(2, "Nommez la charge (2 caractères au moins).").max(80),
    description: texteFacultatif(500),
    categorieId: z.uuid("Choisissez une catégorie."),
    fournisseur: z.string().trim().min(1, "Indiquez le fournisseur.").max(80),
    montant: z
      .number({ error: "Indiquez le montant." })
      .int("Montant en FCFA, sans décimale.")
      .min(1, "Le montant doit être positif.")
      .max(1_000_000_000, "Montant trop élevé."),
    periodicite: z.enum(["JOUR", "SEMAINE", "MOIS", "ANNEE", "PONCTUELLE"], { error: "Choisissez une périodicité." }),
    dateDebut: jour("Indiquez la date de début."),
    prochaineEcheance: jour("Date invalide.").nullable().optional(),
    statut: z.enum(["ACTIF", "SUSPENDU", "RESILIE"], { error: "Choisissez un statut." }).default("ACTIF"),
    dateFin: jour("Date invalide.").nullable().optional(),
  })
  .superRefine((c, ctx) => {
    if (c.periodicite === "PONCTUELLE") {
      if (c.statut !== "ACTIF") ctx.addIssue({ code: "custom", path: ["statut"], message: "Une dépense ponctuelle ne se suspend ni ne se résilie." });
      return;
    }
    if (!c.prochaineEcheance) {
      ctx.addIssue({ code: "custom", path: ["prochaineEcheance"], message: "Indiquez la prochaine échéance." });
    } else if (c.prochaineEcheance < c.dateDebut) {
      ctx.addIssue({ code: "custom", path: ["prochaineEcheance"], message: "La prochaine échéance ne peut pas précéder la date de début." });
    }
    if (c.statut === "RESILIE") {
      if (!c.dateFin) ctx.addIssue({ code: "custom", path: ["dateFin"], message: "Indiquez la date de fin de la charge résiliée." });
      else if (c.dateFin < c.dateDebut) ctx.addIssue({ code: "custom", path: ["dateFin"], message: "La date de fin ne peut pas précéder la date de début." });
    }
  })
  // Champs sans objet effacés : la base refuserait une échéance sur une dépense ponctuelle, ou une fin sans résiliation.
  .transform((c) => ({
    ...c,
    prochaineEcheance: c.periodicite === "PONCTUELLE" ? null : c.prochaineEcheance ?? null,
    dateFin: c.statut === "RESILIE" ? c.dateFin ?? null : null,
  }));

export const resiliationChargeSchema = z.object({
  dateFin: jour("Indiquez la date de fin."),
});

export const listeChargesSchema = z.object({
  statut: z.enum(["ACTIF", "SUSPENDU", "RESILIE"]).optional(),
  categorieId: z.uuid().optional(),
  ponctuelle: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  recherche: z.string().trim().max(80).optional(),
});

export const categorieChargeSchema = z.object({
  nom: z.string().trim().min(2, "Nommez la catégorie (2 caractères au moins).").max(60),
  ordre: z.number().int().min(0).max(1000).optional(),
});

export type ChargeInput = z.infer<typeof chargeSchema>;
export type ListeChargesInput = z.infer<typeof listeChargesSchema>;
export type CategorieChargeInput = z.infer<typeof categorieChargeSchema>;
