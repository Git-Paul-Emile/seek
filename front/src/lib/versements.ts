import type { StatutVersement } from "@/api/versement";
import type { StatusTone } from "@/components/ui/StatusBadge";

export const STATUT_VERSEMENT: Record<StatutVersement, { label: string; tone: StatusTone }> = {
  A_VERSER: { label: "À verser", tone: "attente" },
  EN_COURS: { label: "En cours", tone: "attente" },
  VERSE: { label: "Versé", tone: "positif" },
  ECHEC: { label: "Refusé", tone: "alerte" },
};

/** « 77 123 45 67 » pour un numéro sénégalais de 9 chiffres ; tel quel sinon. */
export const numeroLisible = (numero: string) =>
  /^\d{9}$/.test(numero) ? `${numero.slice(0, 2)} ${numero.slice(2, 5)} ${numero.slice(5, 7)} ${numero.slice(7)}` : numero;
