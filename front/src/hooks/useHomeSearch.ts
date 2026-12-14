import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTypeLogements } from "@/hooks/useTypeLogements";
import { useLieux } from "@/hooks/useRecherche";
import { formatFcfa } from "@/lib/fcfa";
import { libelleBudget, USAGE_URL, type UsageBien } from "@/lib/usage";

// Paliers de budget proposés : repères de saisie, pas des statistiques.
export const BUDGETS: Record<UsageBien, number[]> = {
  HABITATION: [100_000, 200_000, 400_000, 750_000, 1_500_000],
  EVENEMENTIEL: [50_000, 100_000, 250_000, 500_000, 1_000_000],
  VENTE: [25_000_000, 50_000_000, 100_000_000, 200_000_000, 500_000_000],
};

/** Valeurs de recherche géographique partagées par l'accueil et l'en-tête de résultats. */
export const LIEU_SEPARATOR = "|";
export type LieuSelection = { region?: string; ville?: string; quartier?: string };

export const valeurRegion = (region: string) => `region${LIEU_SEPARATOR}${region}`;
export const valeurVille = (ville: string) => `ville${LIEU_SEPARATOR}${ville}`;
export const valeurQuartier = (ville: string, quartier: string) => `quartier${LIEU_SEPARATOR}${ville}${LIEU_SEPARATOR}${quartier}`;

export function lireValeurLieu(value: string): LieuSelection {
  if (!value) return {};
  const parts = value.split(LIEU_SEPARATOR);
  if (parts[0] === "region") return { region: parts[1] };
  if (parts[0] === "ville") return { ville: parts[1] };
  if (parts[0] === "quartier") return { ville: parts[1], quartier: parts[2] };
  // Older saved URLs used "ville" or "ville|quartier".
  return { ville: parts[0], ...(parts[1] ? { quartier: parts[1] } : {}) };
}

export const valeurDepuisFiltresLieu = ({ region, ville, quartier }: LieuSelection) =>
  quartier && ville ? valeurQuartier(ville, quartier) : ville ? valeurVille(ville) : region ? valeurRegion(region) : "";

export interface LieuGroup {
  region: string;
  villes: { nom: string; quartiers: string[] }[];
}

/** Recherche de l'accueil : louer, organiser un événement ou acheter, puis quoi, où, combien. */
export function useHomeSearch() {
  const navigate = useNavigate();
  const { data: typesLogement = [] } = useTypeLogements();
  const { data: lieux } = useLieux();

  const [usage, setUsage] = useState<UsageBien>("HABITATION");
  const [typeLogement, setTypeLogement] = useState("");
  const [lieu, setLieu] = useState("");
  const [budgetMax, setBudgetMax] = useState("");

  const lieuGroups = useMemo<LieuGroup[]>(
    () => (lieux?.regions ?? []).map((region) => ({
      region,
      villes: (lieux?.villesParRegion ?? [])
        .filter((ville) => ville.region === region)
        .map((ville) => ({
          nom: ville.nom,
          quartiers: (lieux?.quartiers ?? [])
            .filter((quartier) => quartier.region === region && quartier.ville === ville.nom)
            .map((quartier) => quartier.nom),
        })),
    })),
    [lieux],
  );

  const budgetOptions = BUDGETS[usage].map((value) => ({
    value: String(value),
    label: `Jusqu'à ${formatFcfa(value)}`,
  }));

  // Seuls les types ouverts à l'usage choisi sont proposés.
  const typesDeLUsage = typesLogement.filter((t) => t.usages.includes(usage));

  const changeUsage = (next: UsageBien) => {
    setUsage(next);
    setBudgetMax("");
    if (typeLogement && !typesLogement.some((t) => t.slug === typeLogement && t.usages.includes(next))) setTypeLogement("");
  };

  const submit = () => {
    const params = new URLSearchParams({ usage: USAGE_URL[usage] });
    if (typeLogement) params.set("typeLogement", typeLogement);
    if (lieu) {
      const selection = lireValeurLieu(lieu);
      if (selection.region) params.set("region", selection.region);
      if (selection.ville) params.set("ville", selection.ville);
      if (selection.quartier) params.set("quartier", selection.quartier);
    }
    if (budgetMax) params.set("prixMax", budgetMax);
    navigate(`/annonces?${params.toString()}`);
  };

  return {
    usage,
    changeUsage,
    typeLogement,
    setTypeLogement,
    typeOptions: typesDeLUsage.map((t) => ({ value: t.slug, label: t.nom })),
    lieu,
    setLieu,
    lieuGroups,
    regionValue: valeurRegion,
    lieuValue: (ville: string, quartier?: string) => (quartier ? valeurQuartier(ville, quartier) : valeurVille(ville)),
    budgetMax,
    setBudgetMax,
    budgetOptions,
    budgetLabel: libelleBudget(usage),
    // Villes classées par nombre de quartiers ayant des annonces publiées : les plus couvertes d'abord.
    villesCouvertes: [...lieuGroups.flatMap((group) => group.villes.map((ville) => ({ ville: ville.nom, couverture: ville.quartiers.length })))]
      .sort((a, b) => b.couverture - a.couverture)
      .map((group) => group.ville),
    submit,
  };
}
