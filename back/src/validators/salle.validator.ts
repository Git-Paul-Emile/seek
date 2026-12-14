import { z } from "zod";
import { ecartJours, estJourValide, jourLocal } from "../utils/fuseauHoraire.js";

const heure = z
  .number({ error: "Heure requise" })
  .int()
  .min(0, "Heure invalide")
  .max(1439, "Heure invalide")
  .refine((minutes) => minutes % 15 === 0, "Les horaires se règlent au quart d'heure.");

/** Nombre maximal de tarifs par salle : assez pour heure, demi-journée, journée, soirée et variantes. */
export const MAX_TARIFS_SALLE = 10;
/** Une date de retour à la disponibilité se fixe au plus deux ans à l'avance. */
export const HORIZON_DISPONIBILITE_JOURS = 731;

/** Fin de la plage en minutes depuis minuit du jour de début : au-delà de 1 440 si elle finit le lendemain. */
const finDePlage = (t: { heureDebut: number; heureFin: number }): number =>
  t.heureFin > t.heureDebut ? t.heureFin : t.heureFin + 1440;

export const tarifSalleSchema = z
  .object({
    id: z.uuid().optional(),
    libelle: z.string().trim().min(2, "Nommez le tarif (2 caractères au moins).").max(60),
    mode: z.enum(["FORFAIT", "HEURE"], { error: "Choisissez au forfait ou à l'heure." }),
    montant: z.number().int("Montant en FCFA, sans décimale.").min(1, "Le montant doit être positif.").max(100_000_000),
    heureDebut: heure,
    heureFin: heure,
    dureeMinHeures: z.number().int().min(1).max(24).nullable().optional(),
  })
  .refine((t) => t.heureDebut !== t.heureFin, { message: "Le début et la fin de la plage doivent être différents.", path: ["heureFin"] })
  .refine((t) => t.mode === "FORFAIT" || !t.dureeMinHeures || t.dureeMinHeures * 60 <= finDePlage(t) - t.heureDebut, {
    message: "La durée minimale dépasse la plage horaire.",
    path: ["dureeMinHeures"],
  });

export const tarifsSalleSchema = z.object({
  tarifs: z.array(tarifSalleSchema).max(MAX_TARIFS_SALLE, `${MAX_TARIFS_SALLE} tarifs au plus.`),
});

/**
 * Disponible : aucune date. Réservée ou en maintenance : le premier jour où la salle redevient
 * disponible, après aujourd'hui (heure de la plateforme).
 */
export const disponibiliteSalleSchema = z.discriminatedUnion("statut", [
  z.object({ statut: z.literal("DISPONIBLE") }),
  z.object({
    statut: z.enum(["RESERVEE", "EN_MAINTENANCE"]),
    disponibleLe: z
      .string({ error: "Indiquez à partir de quand la salle sera disponible." })
      .refine(estJourValide, "Date invalide (format AAAA-MM-JJ).")
      .refine((jour) => ecartJours(jourLocal(), jour) > 0, "Choisissez une date après aujourd'hui.")
      .refine((jour) => ecartJours(jourLocal(), jour) <= HORIZON_DISPONIBILITE_JOURS, "Choisissez une date dans les deux prochaines années."),
  }),
], { error: "Choisissez : disponible, réservée ou en maintenance." });

export type TarifSalleInput = z.infer<typeof tarifSalleSchema>;
export type DisponibiliteSalleInput = z.infer<typeof disponibiliteSalleSchema>;
