import type { StatutDisponibiliteSalle } from "@/api/salle";
import type { StatusTone } from "@/components/ui/StatusBadge";

// Disponibilité d'un espace événementiel, tenue par le propriétaire.

export const DISPONIBILITE_SALLE: Record<StatutDisponibiliteSalle, { label: string; tone: StatusTone }> = {
  DISPONIBLE: { label: "Disponible", tone: "positif" },
  RESERVEE: { label: "Réservée", tone: "attente" },
  EN_MAINTENANCE: { label: "En maintenance", tone: "alerte" },
};

/**
 * Statut à afficher. Le serveur remet la salle disponible le jour fixé (tâche horaire) ;
 * entre-temps, une date atteinte suffit déjà à l'afficher disponible.
 */
export const disponibiliteAffichee = (
  disponibilite: { statut: StatutDisponibiliteSalle; disponibleLe: string | null },
  aujourdhui: string,
): { statut: StatutDisponibiliteSalle; disponibleLe: string | null } =>
  disponibilite.statut !== "DISPONIBLE" && disponibilite.disponibleLe && disponibilite.disponibleLe <= aujourdhui
    ? { statut: "DISPONIBLE", disponibleLe: null }
    : disponibilite;

export { jourLisible } from "./dates";
