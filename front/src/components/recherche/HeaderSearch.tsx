import { useEffect, useMemo, useState } from "react";
import { Building2, CalendarDays, Search } from "lucide-react";
import { LocationField, SearchField } from "@/components/home/HomeSearchForm";
import { BUDGETS, lireValeurLieu, valeurDepuisFiltresLieu, valeurQuartier, valeurRegion, valeurVille, type TransactionChoice, type LieuGroup } from "@/hooks/useHomeSearch";
import { useLieux } from "@/hooks/useRecherche";
import { useRechercheFilters } from "@/hooks/useRechercheFilters";
import { useTypeLogements } from "@/hooks/useTypeLogements";
import { formatFcfa } from "@/lib/fcfa";

// Barre des résultats : mêmes champs, typographie et listes que la recherche de l'accueil.

interface RechercheBrouillon {
  type?: string;
  lieu?: string;
  budget?: string;
}

export function HeaderSearch() {
  const filters = useRechercheFilters();
  const { data: types = [] } = useTypeLogements();
  const { data: lieux } = useLieux();

  const lieuFromUrl = () =>
    valeurDepuisFiltresLieu({ region: filters.get("region"), ville: filters.get("ville"), quartier: filters.get("quartier") });
  const [type, setType] = useState(filters.get("typeLogement"));
  const [lieu, setLieu] = useState(lieuFromUrl);
  const [budget, setBudget] = useState(filters.get("prixMax"));

  useEffect(() => {
    setType(filters.get("typeLogement"));
    setLieu(lieuFromUrl());
    setBudget(filters.get("prixMax"));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dépend uniquement de l'URL
  }, [filters.searchParams]);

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

  const transaction: TransactionChoice = filters.get("typeTransaction") === "vente" ? "vente" : "location";
  const budgetOptions = BUDGETS[transaction].map((value) => ({
    value: String(value),
    label: `Jusqu'à ${formatFcfa(value)}`,
  }));

  const appliquer = ({ type: nextType = type, lieu: nextLieu = lieu, budget: nextBudget = budget }: RechercheBrouillon = {}) => {
    const selection = lireValeurLieu(nextLieu);
    filters.update({
      typeLogement: nextType || null,
      region: selection.region ?? null,
      ville: selection.ville ?? null,
      quartier: selection.quartier ?? null,
      prixMax: nextBudget || null,
      lat: null,
      lng: null,
      pointLabel: null,
      radius: null,
    });
  };

  return (
    <form
      role="search"
      aria-label="Modifier la recherche"
      onSubmit={(event) => {
        event.preventDefault();
        appliquer();
      }}
      className="flex h-[57px] w-full max-w-[760px] min-w-0 items-center rounded-control border border-filet bg-white px-1 py-0.5"
    >
      <div className="grid min-w-0 flex-1 grid-cols-[1fr_1.1fr_1fr] divide-x divide-filet">
        <SearchField
          label="Type de logement"
          icon={Building2}
          value={type}
          onChange={(nextType) => {
            setType(nextType);
            appliquer({ type: nextType });
          }}
          placeholder="Tous les types"
          options={types.map((item) => ({ value: item.slug, label: item.nom }))}
          compact
        />

        <LocationField
          search={{
            lieu,
            setLieu: (nextLieu) => {
              setLieu(nextLieu);
              appliquer({ lieu: nextLieu });
            },
            lieuGroups,
            regionValue: valeurRegion,
            lieuValue: (ville, quartier) => quartier ? valeurQuartier(ville, quartier) : valeurVille(ville),
          }}
          compact
        />

        <SearchField
          label={transaction === "location" ? "Budget par mois" : "Budget"}
          icon={CalendarDays}
          value={budget}
          onChange={(nextBudget) => {
            setBudget(nextBudget);
            appliquer({ budget: nextBudget });
          }}
          placeholder="Sans limite"
          options={budgetOptions}
          compact
        />
      </div>
      <button
        type="submit"
        aria-label="Rechercher"
        className="ml-1 flex size-12 shrink-0 items-center justify-center rounded-control bg-baobab text-white transition-colors duration-hover hover:bg-baobab-900"
      >
        <Search aria-hidden className="size-5" />
      </button>
    </form>
  );
}
