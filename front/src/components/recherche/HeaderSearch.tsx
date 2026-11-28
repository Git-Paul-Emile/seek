import { Fragment, useEffect, useId, useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import { BUDGETS, lireValeurLieu, valeurDepuisFiltresLieu, valeurRegion, valeurVille, valeurQuartier, type TransactionChoice } from "@/hooks/useHomeSearch";
import { useLieux } from "@/hooks/useRecherche";
import { useRechercheFilters } from "@/hooks/useRechercheFilters";
import { useTypeLogements } from "@/hooks/useTypeLogements";
import { formatFcfa } from "@/lib/fcfa";

// Barre de recherche compacte de l'en-tête desktop (maquette « Recherche : liste et carte ») :
// type, où, budget. Les autres filtres actifs sont conservés.

function CompactField({ label, value, onChange, children }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="min-w-0 flex-1 px-5 py-1.5">
      <label htmlFor={id} className="block text-overline font-semibold uppercase text-texte2">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full cursor-pointer appearance-none truncate bg-transparent text-body-l text-encre focus:outline-none"
      >
        {children}
      </select>
    </div>
  );
}

export function HeaderSearch() {
  const filters = useRechercheFilters();
  const { data: types = [] } = useTypeLogements();
  const { data: lieux } = useLieux();

  const lieuFromUrl = () => {
    return valeurDepuisFiltresLieu({ region: filters.get("region"), ville: filters.get("ville"), quartier: filters.get("quartier") });
  };
  const [type, setType] = useState(filters.get("typeLogement"));
  const [lieu, setLieu] = useState(lieuFromUrl);
  const [budget, setBudget] = useState(filters.get("prixMax"));

  // Resynchronise les brouillons quand l'URL change (tiroir de filtres, retour arrière).
  useEffect(() => {
    setType(filters.get("typeLogement"));
    setLieu(lieuFromUrl());
    setBudget(filters.get("prixMax"));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dépend uniquement de l'URL
  }, [filters.searchParams]);

  const transaction: TransactionChoice = filters.get("typeTransaction") === "vente" ? "vente" : "location";
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const selection = lireValeurLieu(lieu);
    filters.update({
      typeLogement: type,
      region: selection.region ?? null,
      ville: selection.ville ?? null,
      quartier: selection.quartier ?? null,
      prixMax: budget,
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
      onSubmit={submit}
      className="flex max-w-[760px] items-center divide-x divide-filet rounded-full border border-filet bg-white py-1 pl-1 pr-1.5"
    >
      <CompactField label="Type" value={type} onChange={setType}>
        <option value="">Tous les types</option>
        {types.map((t) => (
          <option key={t.id} value={t.slug}>
            {t.nom}
          </option>
        ))}
      </CompactField>
      <CompactField label="Où" value={lieu} onChange={setLieu}>
        <option value="">Tout le Sénégal</option>
        {(lieux?.regions ?? []).map((region) => (
          <optgroup key={region} label={`Région de ${region}`}>
            <option value={valeurRegion(region)}>{`Toute la région de ${region}`}</option>
            {(lieux?.villesParRegion ?? []).filter((ville) => ville.region === region).map((ville) => (
              <Fragment key={ville.nom}>
                <option value={valeurVille(ville.nom)}>{`${ville.nom} (ville / commune)`}</option>
                {(lieux?.quartiers ?? [])
                  .filter((quartier) => quartier.region === region && quartier.ville === ville.nom)
                  .map((quartier) => (
                    <option key={`${ville.nom}-${quartier.nom}`} value={valeurQuartier(ville.nom, quartier.nom)}>
                      {`${quartier.nom}, ${ville.nom}`}
                    </option>
                  ))}
              </Fragment>
            ))}
          </optgroup>
        ))}
      </CompactField>
      <CompactField label="Budget" value={budget} onChange={setBudget}>
        <option value="">Sans limite</option>
        {BUDGETS[transaction].map((value) => (
          <option key={value} value={String(value)}>
            {`≤ ${formatFcfa(value)}`}
          </option>
        ))}
      </CompactField>
      <div className="border-none pl-2">
        <button
          type="submit"
          aria-label="Rechercher"
          className="flex size-12 items-center justify-center rounded-full bg-baobab text-white transition-colors duration-hover hover:bg-baobab-900"
        >
          <Search aria-hidden className="size-5" />
        </button>
      </div>
    </form>
  );
}
