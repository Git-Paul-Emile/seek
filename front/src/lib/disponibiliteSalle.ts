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

/** « 20 décembre 2026 », « 1er mars 2027 » pour un jour « AAAA-MM-JJ », sans décalage de fuseau. */
export const jourLisible = (jour: string): string => {
  const date = new Date(`${jour}T00:00:00Z`);
  const quantieme = date.getUTCDate() === 1 ? "1er" : String(date.getUTCDate());
  const moisAnnee = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", month: "long", year: "numeric" }).format(date);
  return `${quantieme} ${moisAnnee}`;
};
