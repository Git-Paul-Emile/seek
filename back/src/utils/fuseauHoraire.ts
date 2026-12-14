/**
 * Heure locale de la plateforme. Les horaires des tarifs de salle (18 h à 2 h) s'entendent dans ce fuseau,
 * comme le jour courant qui décide si une salle est redevenue disponible.
 * Réglable par FUSEAU_HORAIRE (nom IANA, ex. Africa/Dakar).
 */
export const FUSEAU_HORAIRE_PLATEFORME = process.env.FUSEAU_HORAIRE?.trim() || "Africa/Dakar";

const FORMAT_JOUR = /^\d{4}-\d{2}-\d{2}$/;

/** Vrai pour une date « AAAA-MM-JJ » qui existe au calendrier. */
export const estJourValide = (jour: string): boolean => {
  if (!FORMAT_JOUR.test(jour)) return false;
  const [annee, mois, date] = jour.split("-").map(Number) as [number, number, number];
  const d = new Date(Date.UTC(annee, mois - 1, date));
  return d.getUTCFullYear() === annee && d.getUTCMonth() === mois - 1 && d.getUTCDate() === date;
};

/** Jour « AAAA-MM-JJ » d'un instant dans le fuseau de la plateforme. */
export const jourLocal = (instant: Date = new Date(), fuseau = FUSEAU_HORAIRE_PLATEFORME): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: fuseau, year: "numeric", month: "2-digit", day: "2-digit" }).format(instant);

/** Écart en jours entre deux dates « AAAA-MM-JJ » (b moins a). */
export const ecartJours = (a: string, b: string): number => {
  const versMs = (jour: string) => {
    const [annee, mois, date] = jour.split("-").map(Number) as [number, number, number];
    return Date.UTC(annee, mois - 1, date);
  };
  return Math.round((versMs(b) - versMs(a)) / 86_400_000);
};

/** Une colonne DATE se lit et s'écrit en minuit UTC : « 2026-12-20 » devient 2026-12-20T00:00:00Z. */
export const jourVersDate = (jour: string): Date => new Date(`${jour}T00:00:00.000Z`);
