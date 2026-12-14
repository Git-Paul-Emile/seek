import { Fragment, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueries, useQuery } from "@tanstack/react-query";
import * as Dialog from "@radix-ui/react-dialog";
import { Check, MapPin, Minus, Plus, Trophy, X } from "lucide-react";
import { fetchAnnoncePublique, fetchRecherchePublique, type Bien } from "@/api/bien";
import { EmptyState } from "@/components/brand/EmptyState";
import { PropertyIllustration } from "@/components/brand/PropertyIllustration";
import { illustrationForType } from "@/components/brand/illustrationKind";
import {
  SECTIONS_COMPARAISON,
  ligneDifferente,
  meilleursIndex,
  type LigneComparaison,
  type Valeur,
} from "@/components/comparison/comparaisonLignes";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/Switch";
import { useComparison } from "@/context/ComparisonContext";
import { formatDateLongue } from "@/lib/dates";
import { formatFcfa, formatMontant, libelleFrequence } from "@/lib/fcfa";
import { cn } from "@/lib/utils";
import { LIBELLE_USAGE } from "@/lib/usage";

const MAX_BIENS = 3;
const MIN_BIENS = 2;
const DEUX_MINUTES_MS = 2 * 60 * 1000;
const LARGEUR_COLONNE = 280;
const LARGEUR_LIBELLE = 184;

function Cellule({ ligne, valeur }: { ligne: LigneComparaison; valeur: Valeur }) {
  if (valeur === null || valeur === undefined) return <span className="text-texte2">Non précisé</span>;
  if (ligne.type === "oui-non") {
    return valeur ? (
      <span className="text-baobab">Oui</span>
    ) : (
      <span className="inline-flex items-center gap-2 text-texte2">
        <Minus aria-hidden className="size-4" /> Non
      </span>
    );
  }
  if (ligne.type === "prix" && typeof valeur === "number") return <span className="tabular">{formatFcfa(valeur)}</span>;
  if (ligne.type === "nombre" && typeof valeur === "number") {
    return <span className="tabular">{formatMontant(valeur)}{ligne.unite ? ` ${ligne.unite}` : ""}</span>;
  }
  if (ligne.type === "date" && typeof valeur === "string") return <span>{formatDateLongue(valeur)}</span>;
  return <span>{String(valeur)}</span>;
}

function EnTeteBien({ bien }: { bien: Bien }) {
  const [descriptionOuverte, setDescriptionOuverte] = useState(false);
  const transaction = bien.usage ? LIBELLE_USAGE[bien.usage] : "Annonce";
  const localisation = [bien.quartier, bien.ville, bien.region].filter(Boolean).join(", ");

  const frequence = libelleFrequence(bien.frequencePaiement);
  return (
    <article className="w-full">
      <div className="relative aspect-[16/10] overflow-hidden rounded-[10px] bg-surface">
        {bien.photos[0] ? (
          <img src={bien.photos[0]} alt={bien.titre ?? "Photo du logement"} className="h-full w-full object-cover" />
        ) : (
          <PropertyIllustration kind={illustrationForType(bien.typeLogement?.slug)} />
        )}
        {bien.estMisEnAvant && (
          <span className="absolute left-3 top-3 rounded-full bg-soleil px-2.5 py-1 text-caption font-bold text-encre">
            Premium
          </span>
        )}
      </div>

      <div className="pt-3">
        <div className="flex items-start justify-between gap-2">
          <p className="text-[20px] font-bold leading-tight text-encre">
            {bien.prix !== null ? formatFcfa(bien.prix) : "Prix sur demande"}
            {frequence && <span className="ml-1 text-caption font-medium text-texte2">/ {frequence}</span>}
          </p>
          <span className="shrink-0 rounded-full bg-surface px-2.5 py-1 text-caption font-semibold text-baobab">{transaction}</span>
        </div>
        <h2 className="mt-2 line-clamp-2 min-h-12 text-body-m font-semibold text-encre">{bien.titre ?? "Annonce immobilière"}</h2>
        <p className="mt-1 flex min-h-5 items-center gap-1.5 truncate text-caption text-texte2">
          <MapPin aria-hidden className="size-4 shrink-0 text-baobab" />
          <span className="truncate">{localisation || "Sénégal"}</span>
        </p>
        {bien.description && (
          <p className={cn("mt-2 text-caption leading-relaxed text-texte2", !descriptionOuverte && "line-clamp-2")}>
            {bien.description}
          </p>
        )}
        <div className="mt-2 flex min-h-10 items-center justify-between gap-3">
          {bien.description ? (
            <button
              type="button"
              aria-expanded={descriptionOuverte}
              onClick={() => setDescriptionOuverte((ouverte) => !ouverte)}
              className="shrink-0 text-caption font-semibold text-baobab hover:underline"
            >
              {descriptionOuverte ? "Moins de détails" : "Plus de détails"}
            </button>
          ) : <span />}
          <Link to={`/annonce/${bien.id}`} className="shrink-0 text-caption font-semibold text-baobab hover:underline">
            Voir l’annonce
          </Link>
        </div>
      </div>
    </article>
  );
}

function CarteSelectionBien({
  bien,
  selectionnee,
  selectionPleine,
  onToggle,
}: {
  bien: Bien;
  selectionnee: boolean;
  selectionPleine: boolean;
  onToggle: () => void;
}) {
  const disabled = !selectionnee && selectionPleine;
  return (
    <button
      type="button"
      aria-pressed={selectionnee}
      disabled={disabled}
      onClick={onToggle}
      className={cn(
        "group relative overflow-hidden rounded-[10px] border bg-white text-left transition-colors",
        selectionnee ? "border-baobab bg-baobab-100" : "border-filet hover:border-baobab",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      <div className="relative aspect-[16/10] overflow-hidden bg-surface">
        {bien.photos[0] ? (
          <img src={bien.photos[0]} alt="" className="h-full w-full object-cover" />
        ) : (
          <PropertyIllustration kind={illustrationForType(bien.typeLogement?.slug)} />
        )}
        {selectionnee && (
          <span aria-label="Sélectionné" className="absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-baobab text-white shadow-sm">
            <Check aria-hidden className="size-4" strokeWidth={3} />
          </span>
        )}
      </div>
      <span className="block p-3">
        <span className="block truncate text-body-m font-semibold text-encre">{bien.titre ?? "Annonce immobilière"}</span>
        <span className="mt-1 block truncate text-caption text-texte2">{[bien.quartier, bien.ville].filter(Boolean).join(", ") || "Sénégal"}</span>
        <span className="mt-2 block text-body-m font-bold text-encre">{bien.prix !== null ? formatFcfa(bien.prix) : "Prix sur demande"}</span>
      </span>
    </button>
  );
}

export default function ComparaisonPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [differencesSeules, setDifferencesSeules] = useState(false);
  const [selecteurOuvert, setSelecteurOuvert] = useState(false);
  const [idsSelectionnes, setIdsSelectionnes] = useState<string[]>([]);
  const { replace } = useComparison();
  const ids = Array.from(new Set((searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean))).slice(0, MAX_BIENS);

  const resultats = useQueries({
    queries: ids.map((id) => ({
      queryKey: ["annonce-publie", id],
      queryFn: () => fetchAnnoncePublique(id),
      staleTime: DEUX_MINUTES_MS,
    })),
  });
  const chargement = resultats.some((r) => r.isPending);
  const echec = resultats.some((r) => r.isError);
  const biens = resultats.map((r) => r.data).filter((b): b is Bien => Boolean(b));
  const typeReference = biens[0];
  const annoncesParType = useQuery({
    queryKey: ["comparaison-annonces-type", typeReference?.typeLogementId],
    queryFn: () => fetchRecherchePublique({
      typeLogement: typeReference?.typeLogement?.slug,
      limit: 50,
      sortBy: "createdAt",
      sortOrder: "desc",
    }),
    enabled: selecteurOuvert && Boolean(typeReference?.typeLogementId),
    staleTime: DEUX_MINUTES_MS,
  });
  const optionsBien = useMemo(() => {
    const disponibles = [...biens, ...(annoncesParType.data?.items ?? [])];
    return Array.from(new Map(
      disponibles
        .filter((bien) => bien.typeLogementId === typeReference?.typeLogementId)
        .map((bien) => [bien.id, bien]),
    ).values());
  }, [annoncesParType.data?.items, biens, typeReference?.typeLogementId]);

  const ouvrirSelecteur = () => {
    setIdsSelectionnes(ids);
    setSelecteurOuvert(true);
  };

  const basculerSelection = (id: string) => {
    setIdsSelectionnes((selection) => {
      if (selection.includes(id)) return selection.filter((element) => element !== id);
      if (selection.length >= MAX_BIENS) return selection;
      return [...selection, id];
    });
  };

  const enregistrerSelection = () => {
    const selection = idsSelectionnes.slice(0, MAX_BIENS);
    const biensSelectionnes = selection
      .map((id) => optionsBien.find((bien) => bien.id === id))
      .filter((bien): bien is Bien => Boolean(bien));
    replace(biensSelectionnes);
    setSearchParams({ ids: selection.join(",") }, { replace: true });
    setSelecteurOuvert(false);
  };

  if (ids.length < MIN_BIENS) {
    return (
      <div className="container">
        <EmptyState
          titreNiveau="h1"
          titre="Choisissez deux annonces à comparer"
          texte="Dans la recherche, cochez « Comparer » sur deux ou trois annonces, puis ouvrez la comparaison."
          action={
            <Button asChild>
              <Link to="/annonces">Voir les annonces</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <Dialog.Root open={selecteurOuvert} onOpenChange={setSelecteurOuvert}>
      <main className="mx-auto w-full max-w-[1600px] px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
      <div className="flex flex-col items-start gap-3 border-b border-filet pb-6">
        <div>
          <h1 className="text-h1 font-bold text-encre">Comparer les annonces</h1>
          {!chargement && <p className="mt-2 text-body-l text-texte2">{biens.length} biens côte à côte pour choisir plus facilement.</p>}
        </div>
        <Switch label="Différences seulement" checked={differencesSeules} onChange={setDifferencesSeules} className="min-h-10 text-body-m" />
      </div>

      {echec && (
        <p className="mt-6 rounded-card border border-filet bg-surface p-4 text-body-m text-encre">
          Une annonce n’a pas pu être chargée. Les autres restent comparées ci-dessous.
        </p>
      )}

      {chargement ? (
        <div className="mt-8 h-96 animate-pulse rounded-card bg-surface" aria-label="Chargement de la comparaison" />
      ) : (
        <section className="mt-6" aria-label="Tableau comparatif des annonces">
          <p className="mb-3 text-caption text-texte2 sm:hidden">Faites défiler horizontalement pour comparer les biens.</p>
          <div className="overflow-x-auto overscroll-x-contain">
            <table
              className="table-fixed border-collapse text-left"
              style={{ width: `${LARGEUR_LIBELLE + biens.length * LARGEUR_COLONNE}px`, minWidth: `${LARGEUR_LIBELLE + biens.length * LARGEUR_COLONNE}px` }}
            >
              <caption className="sr-only">Comparaison détaillée des annonces sélectionnées</caption>
              <thead>
                <tr className="border-b border-filet">
                  <th
                    scope="col"
                    className="sticky left-0 z-20 w-[184px] bg-white px-3 pb-5 align-middle sm:px-4"
                    style={{ minWidth: LARGEUR_LIBELLE }}
                  >
                    <button
                      type="button"
                      onClick={ouvrirSelecteur}
                      aria-label="Gérer les annonces à comparer"
                      className="mx-auto flex size-14 items-center justify-center rounded-full bg-baobab text-white transition-colors hover:bg-baobab-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-baobab"
                    >
                      <Plus aria-hidden className="size-6" />
                    </button>
                  </th>
                  {biens.map((bien) => (
                    <th key={bien.id} scope="col" className="w-[280px] px-3 pb-5 align-top font-normal sm:px-4" style={{ minWidth: LARGEUR_COLONNE }}>
                      <EnTeteBien bien={bien} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {SECTIONS_COMPARAISON.map((section) => {
                  // Le prix est déjà mis en évidence dans chaque fiche d’annonce au-dessus.
                  const lignes = section.lignes.filter((ligne) => {
                    if (section.titre === "Prix" && ligne.libelle === "Prix") return false;
                    return !differencesSeules || ligneDifferente(biens.map(ligne.valeur));
                  });
                  if (lignes.length === 0) return null;
                  const titreSection = section.titre === "Prix" ? "Conditions de location" : section.titre;
                  return (
                    <Fragment key={section.titre}>
                      <tr className="bg-surface">
                        <th
                          scope="colgroup"
                          colSpan={biens.length + 1}
                          className="px-4 py-3 text-overline font-bold uppercase tracking-[0.08em] text-texte2"
                        >
                          {titreSection}
                        </th>
                      </tr>
                      {lignes.map((ligne) => {
                        const valeurs = biens.map(ligne.valeur);
                        const meilleurs = meilleursIndex(ligne, valeurs);
                        return (
                          <tr key={ligne.libelle} className="h-16 border-b border-filet">
                            <th
                              scope="row"
                              className="sticky left-0 z-10 bg-white px-3 py-3 text-body-m font-semibold text-encre sm:px-4"
                              style={{ minWidth: LARGEUR_LIBELLE }}
                            >
                              {ligne.libelle}
                            </th>
                            {valeurs.map((valeur, index) => (
                              <td
                                key={biens[index].id}
                                className={cn("px-3 py-3 text-body-m text-encre sm:px-4", meilleurs.has(index) && "bg-baobab-100 font-semibold")}
                              >
                                <span className="inline-flex flex-wrap items-center gap-2">
                                  <Cellule ligne={ligne} valeur={valeur} />
                                  {meilleurs.has(index) && (
                                    <span className="inline-flex items-center gap-1 text-caption font-bold text-baobab">
                                      <Trophy aria-hidden className="size-4" /> Meilleur
                                    </span>
                                  )}
                                </span>
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
      </main>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[90] bg-encre/50 data-[state=open]:animate-overlay-in" />
        <Dialog.Content className="modal-no-scrollbars fixed inset-x-0 bottom-0 z-[91] flex max-h-[92dvh] flex-col rounded-t-sheet bg-white p-5 focus:outline-none sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-[min(900px,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-sheet sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="text-h3 font-bold text-encre">Ajouter des annonces à comparer</Dialog.Title>
              <Dialog.Description className="mt-1 text-body-m text-texte2">
                Choisissez des annonces de type {typeReference?.typeLogement?.nom ?? "identique"}. Vous pouvez comparer jusqu’à trois biens.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button type="button" aria-label="Fermer" className="flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-surface">
                <X aria-hidden className="size-5" />
              </button>
            </Dialog.Close>
          </div>

          <div className="mt-5 min-h-0 flex-1 overflow-y-auto">
            <p className="mb-3 text-caption font-semibold text-texte2">{idsSelectionnes.length}/{MAX_BIENS} annonces sélectionnées</p>
            {annoncesParType.isPending ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4" aria-label="Chargement des annonces">
                {Array.from({ length: 6 }, (_, index) => <div key={index} className="aspect-[4/3] animate-pulse rounded-card bg-surface" />)}
              </div>
            ) : annoncesParType.isError ? (
              <p className="rounded-card bg-surface p-4 text-body-m text-texte2">Impossible de charger les autres annonces de ce type.</p>
            ) : optionsBien.length === 0 ? (
              <p className="rounded-card bg-surface p-4 text-body-m text-texte2">Aucune autre annonce disponible pour ce type de bien.</p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
                {optionsBien.map((bien) => (
                  <CarteSelectionBien
                    key={bien.id}
                    bien={bien}
                    selectionnee={idsSelectionnes.includes(bien.id)}
                    selectionPleine={idsSelectionnes.length >= MAX_BIENS}
                    onToggle={() => basculerSelection(bien.id)}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="mt-5 flex items-center justify-between gap-3 border-t border-filet pt-4">
            <span className="text-caption text-texte2">Sélectionnez au moins deux biens.</span>
            <Button onClick={enregistrerSelection} disabled={idsSelectionnes.length < MIN_BIENS}>
              Enregistrer
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
