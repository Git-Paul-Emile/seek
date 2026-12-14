import { format, formatDistanceToNowStrict } from "date-fns";
import { fr } from "date-fns/locale";

// Dates de la charte « Écrire pour Seek » : en toutes lettres dans le texte (1er novembre 2026).

/** « 1er novembre 2026 », « 5 novembre 2026 ». */
export const formatDateLongue = (date: string | Date): string => {
  const valeur = new Date(date);
  const jour = valeur.getDate() === 1 ? "1er" : String(valeur.getDate());
  return `${jour} ${format(valeur, "MMMM yyyy", { locale: fr })}`;
};

/** « il y a 3 jours ». */
export const formatIlYA = (date: string | Date): string =>
  formatDistanceToNowStrict(new Date(date), { locale: fr, addSuffix: true });

/** « 20 décembre 2026 », « 1er mars 2027 » pour un jour « AAAA-MM-JJ », sans décalage de fuseau. */
export const jourLisible = (jour: string): string => {
  const date = new Date(`${jour}T00:00:00Z`);
  const quantieme = date.getUTCDate() === 1 ? "1er" : String(date.getUTCDate());
  const moisAnnee = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", month: "long", year: "numeric" }).format(date);
  return `${quantieme} ${moisAnnee}`;
};
