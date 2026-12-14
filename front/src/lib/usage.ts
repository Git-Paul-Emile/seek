// Usage d'un bien : ce que le propriétaire en fait. Chaque usage a son propre parcours
// (bail et loyers pour l'habitation, tarifs et disponibilité pour un espace événementiel, simple annonce pour la vente).

export type UsageBien = "HABITATION" | "EVENEMENTIEL" | "VENTE";

export const USAGES_BIEN: readonly UsageBien[] = ["HABITATION", "EVENEMENTIEL", "VENTE"];

/** Libellé court affiché sur les annonces. */
export const LIBELLE_USAGE: Record<UsageBien, string> = {
  HABITATION: "Location",
  EVENEMENTIEL: "Espace événementiel",
  VENTE: "Vente",
};

/** Choix proposé au propriétaire quand il ajoute un bien. */
export const CHOIX_USAGE: Record<UsageBien, { titre: string; description: string }> = {
  HABITATION: { titre: "Louer pour habitation", description: "Bail, loyers et quittances gérés dans Seek." },
  EVENEMENTIEL: { titre: "Louer un espace événementiel", description: "Salle de fête, de conférence : vos tarifs et votre disponibilité ; les clients vous contactent." },
  VENTE: { titre: "Trouver des acheteurs", description: "Votre bien gagne en visibilité ; la vente se conclut en dehors de Seek." },
};

/** Entrée de navigation publique pour chaque usage. */
export const NAVIGATION_USAGE: Record<UsageBien, string> = {
  HABITATION: "Louer",
  EVENEMENTIEL: "Événements",
  VENTE: "Acheter",
};

/** Valeur dans l'URL de recherche (?usage=habitation). */
export const USAGE_URL: Record<UsageBien, string> = {
  HABITATION: "habitation",
  EVENEMENTIEL: "evenementiel",
  VENTE: "vente",
};

/** Lit l'usage d'une URL de recherche, y compris les anciens liens ?typeTransaction=location|vente. */
export function usageDepuisRecherche(sp: URLSearchParams): UsageBien | undefined {
  const valeur = sp.get("usage")?.toLowerCase();
  const trouve = USAGES_BIEN.find((usage) => USAGE_URL[usage] === valeur);
  if (trouve) return trouve;
  const ancien = sp.get("typeTransaction")?.toLowerCase();
  if (ancien === "location") return "HABITATION";
  if (ancien === "vente") return "VENTE";
  return undefined;
}

export const lienRechercheUsage = (usage: UsageBien) => `/annonces?usage=${USAGE_URL[usage]}`;

/** Seule une location pour habitation a un bail, un échéancier de loyers et des quittances. */
export const usageAvecBail = (usage: UsageBien | null | undefined): boolean => usage === "HABITATION";

/** Libellé du budget ou du prix selon l'usage. */
export const libelleBudget = (usage: UsageBien | undefined): string =>
  usage === "HABITATION" ? "Budget par mois" : usage === "EVENEMENTIEL" ? "Budget par événement" : "Budget";
