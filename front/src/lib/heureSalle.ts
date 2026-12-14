// Heures des tarifs de salle : minutes depuis minuit, affichées « 18 h 30 », et jour courant dans le fuseau de la plateforme.

/** « 18 h » ou « 18 h 30 » ; au-delà de minuit, l'heure du lendemain. */
export const libelleHeure = (minutes: number): string => {
  const m = ((minutes % 1440) + 1440) % 1440;
  const heures = Math.floor(m / 60);
  const reste = m % 60;
  return reste === 0 ? `${heures} h` : `${heures} h ${String(reste).padStart(2, "0")}`;
};

/** « 18 h à 2 h (lendemain) ». */
export const libellePlage = (heureDebut: number, heureFin: number): string =>
  `${libelleHeure(heureDebut)} à ${libelleHeure(heureFin)}${heureFin <= heureDebut ? " (lendemain)" : ""}`;

/** Valeur d'un champ <input type="time"> (« 18:30 ») vers des minutes. */
export const minutesDepuisSaisie = (valeur: string): number | null => {
  const correspondance = /^(\d{2}):(\d{2})$/.exec(valeur);
  if (!correspondance) return null;
  return Number(correspondance[1]) * 60 + Number(correspondance[2]);
};

/** Minutes vers la valeur d'un champ <input type="time">. */
export const saisieDepuisMinutes = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Date « AAAA-MM-JJ » d'un instant, dans le fuseau donné. */
export const jourDansFuseau = (instant: Date, fuseau: string): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: fuseau, year: "numeric", month: "2-digit", day: "2-digit" }).format(instant);
