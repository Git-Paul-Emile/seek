import { Fragment, useId, useMemo, useState } from "react";
import { Building2, CalendarDays, ChevronDown, MapPin, Search } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import * as Popover from "@radix-ui/react-popover";
import { Button } from "@/components/ui/button";
import { lireValeurLieu, type useHomeSearch } from "@/hooks/useHomeSearch";
import { cn } from "@/lib/utils";

type HomeSearch = ReturnType<typeof useHomeSearch>;

interface SearchFieldProps {
  label: string;
  icon: LucideIcon;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  options: { value: string; label: string }[];
  compact?: boolean;
  includePlaceholder?: boolean;
  disabled?: boolean;
  className?: string;
}

export function SearchField({ label, icon: Icon, value, onChange, placeholder, options, compact = false, includePlaceholder = true, disabled = false, className }: SearchFieldProps) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const valueLabel = options.find((option) => option.value === value)?.label ?? placeholder;

  const choix = includePlaceholder ? [{ value: "", label: placeholder }, ...options] : options;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <div className={cn("relative min-w-0", compact ? "px-2 py-1" : "px-3 py-2.5 lg:px-4", className)}>
      <div className="flex items-center gap-2">
        <Icon aria-hidden className="size-4 shrink-0 text-texte2" strokeWidth={1.8} />
        <span className={cn("block min-w-0 truncate text-[#64748B]", compact ? "text-[12px] leading-[15px]" : "text-[14px] leading-5")}>
          {label}
        </span>
      </div>
      <div className={cn("relative", compact ? "mt-0.5 pl-6" : "mt-1 pl-6")}>
        <Popover.Trigger asChild>
          <button
            type="button"
            aria-label={`${label}: ${valueLabel}`}
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            disabled={disabled}
            className={cn("flex w-full items-center justify-between gap-2 text-left font-medium text-[#1F2937] focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60", compact ? "text-[14px] leading-[19px]" : "text-[16px]")}
          >
            <span className="truncate">{valueLabel}</span>
            <ChevronDown aria-hidden className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")} />
          </button>
        </Popover.Trigger>
      </div>
      <Popover.Portal>
        <Popover.Content
          id={listId}
          role="listbox"
          aria-label={label}
          side="bottom"
          align="start"
          sideOffset={8}
          collisionPadding={12}
          className="z-[120] max-h-64 w-[min(22rem,calc(100vw_-_1.5rem))] overflow-y-auto rounded-2xl border border-filet bg-white p-2.5 text-[#1F2937] shadow-xl"
        >
          {choix.map((option) => (
            <button
              key={option.value || "all"}
              type="button"
              role="option"
              aria-selected={value === option.value}
              onClick={() => {
                onChange(option.value);
                setOpen(false);
              }}
              className={cn("w-full rounded-lg px-3 py-2 text-left text-[16px] text-[#1F2937] hover:bg-baobab/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring", value === option.value && "bg-baobab/10")}
            >
              {option.label}
            </button>
          ))}
        </Popover.Content>
      </Popover.Portal>
      </div>
    </Popover.Root>
  );
}

const normaliser = (texte: string) =>
  texte.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr").trim();

interface LocationSearch {
  lieu: string;
  setLieu: (value: string) => void;
  lieuGroups: HomeSearch["lieuGroups"];
  regionValue: HomeSearch["regionValue"];
  lieuValue: HomeSearch["lieuValue"];
}

export function LocationField({ search, compact = false }: { search: LocationSearch; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchId = useId();
  const selection = lireValeurLieu(search.lieu);
  const label = selection.region
    ? `Région de ${selection.region}`
    : "Région, ville ou quartier";
  const valueLabel = selection.quartier
    ? `${selection.quartier}, ${selection.ville}`
    : selection.ville
      ? selection.ville
      : selection.region
        ? "Toute la région"
        : "Tout le Sénégal";

  const filteredGroups = useMemo(() => {
    const needle = normaliser(query);
    return search.lieuGroups
      .map((group) => {
        const regionMatches = normaliser(group.region).includes(needle);
        const villes = group.villes
          .map((item) => {
            const villeMatches = normaliser(item.nom).includes(needle);
            const quartiers = item.quartiers.filter((quartier) =>
              !needle || regionMatches || villeMatches || normaliser(quartier).includes(needle),
            );
            return { ...item, quartiers, matches: !needle || regionMatches || villeMatches || quartiers.length > 0 };
          })
          .filter((item) => item.matches);
        return { ...group, villes, matches: !needle || regionMatches || villes.length > 0 };
      })
      .filter((group) => group.matches);
  }, [query, search.lieuGroups]);

  const choose = (value: string) => {
    search.setLieu(value);
    setOpen(false);
    setQuery("");
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <div className={cn("relative min-w-0", compact ? "px-2 py-1" : "px-3 py-2.5 lg:px-4")}>
      <div className="flex items-center gap-2">
        <MapPin aria-hidden className="size-4 shrink-0 text-texte2" strokeWidth={1.8} />
        <span className={cn("block min-w-0 truncate text-[#64748B]", compact ? "text-[12px] leading-[15px]" : "text-[14px] leading-5")}>{label}</span>
      </div>
      <div className={cn(compact ? "mt-0.5 pl-6" : "mt-1 pl-6")}>
        <Popover.Trigger asChild>
          <button
            type="button"
            aria-label={`${label}: ${valueLabel}`}
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={open ? searchId : undefined}
            className={cn("flex w-full items-center justify-between gap-2 text-left font-medium text-[#1F2937] focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring", compact ? "text-[14px] leading-[19px]" : "text-[16px]")}
          >
            <span className="truncate">{valueLabel}</span>
            <ChevronDown aria-hidden className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")} />
          </button>
        </Popover.Trigger>
      </div>

      </div>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="start"
          sideOffset={8}
          collisionPadding={12}
          className="z-[120] w-[min(22rem,calc(100vw_-_1.5rem))] max-w-[calc(100vw_-_1.5rem)] overflow-hidden rounded-2xl border border-filet bg-white p-2.5 text-[#1F2937] shadow-xl"
        >
          <div className="flex items-center gap-2 rounded-full border border-filet px-3 py-2">
            <Search aria-hidden className="size-4 shrink-0 text-texte2" />
            <input
              autoFocus
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Rechercher une région..."
              aria-label="Rechercher une région, une ville ou un quartier"
              className="min-w-0 flex-1 bg-transparent text-[16px] text-[#1F2937] outline-none placeholder:text-[#64748B]"
            />
          </div>
          <div id={searchId} className="mt-2 max-h-64 overflow-y-auto" role="listbox" aria-label="Régions, villes et quartiers">
            <button
              type="button"
              role="option"
              aria-selected={!search.lieu}
              onClick={() => choose("")}
              className={cn("flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[16px] text-[#1F2937] hover:bg-baobab/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring", !search.lieu && "bg-baobab/10")}
            >
              <span>Tout le Sénégal</span>
            </button>
            {filteredGroups.length === 0 ? (
              <p className="px-3 py-4 text-body-s text-texte2">Aucun lieu trouvé.</p>
            ) : (
              filteredGroups.map((group) => (
                <div key={group.region} role="group" aria-label={`Région de ${group.region}`} className="mt-2">
                  <p className="px-3 py-1.5 text-[14px] font-semibold uppercase tracking-wide text-[#64748B]">
                    Région de {group.region}
                  </p>
                  <button
                    type="button"
                    role="option"
                    aria-selected={selection.region === group.region && !selection.ville}
                    onClick={() => choose(search.regionValue(group.region))}
                    className={cn("flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[16px] text-[#1F2937] hover:bg-baobab/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring", selection.region === group.region && !selection.ville && "bg-baobab/10")}
                  >
                    <span>Toute la région de {group.region}</span>
                  </button>
                  {group.villes.map((item) => (
                    <Fragment key={item.nom}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={selection.ville === item.nom && !selection.quartier}
                        onClick={() => choose(search.lieuValue(item.nom))}
                        className={cn("flex w-full items-center justify-between rounded-lg px-3 py-2 pl-5 text-left text-[16px] text-[#1F2937] hover:bg-baobab/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring", selection.ville === item.nom && !selection.quartier && "bg-baobab/10")}
                      >
                        <span>{item.nom}</span>
                      </button>
                      {(selection.ville === item.nom || Boolean(query && item.quartiers.some((quartier) => normaliser(quartier).includes(normaliser(query))))) &&
                        item.quartiers
                          .filter((quartier) => !query || normaliser(quartier).includes(normaliser(query)))
                          .map((quartier) => (
                            <button
                              key={`${item.nom}-${quartier}`}
                              type="button"
                              role="option"
                              aria-selected={selection.ville === item.nom && selection.quartier === quartier}
                              onClick={() => choose(search.lieuValue(item.nom, quartier))}
                              className={cn("flex w-full items-center justify-between rounded-lg px-3 py-2 pl-8 text-left text-[16px] text-[#1F2937] hover:bg-baobab/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring", selection.ville === item.nom && selection.quartier === quartier && "bg-baobab/10")}
                            >
                              <span>{quartier}</span>
                            </button>
                          ))}
                    </Fragment>
                  ))}
                </div>
              ))
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function HomeSearchForm({ search }: { search: HomeSearch }) {
  return (
    <form
      role="search"
      aria-label="Rechercher un logement"
      onSubmit={(event) => {
        event.preventDefault();
        search.submit();
      }}
      className="rounded-[22px] bg-white p-1.5 shadow-lg shadow-black/10"
    >
      <div className="divide-y divide-filet lg:grid lg:grid-cols-[1fr_1.1fr_1fr] lg:divide-x lg:divide-y-0">
        <SearchField
          label="Type de logement"
          icon={Building2}
          value={search.typeLogement}
          onChange={search.setTypeLogement}
          placeholder="Tous les types"
          options={search.typeOptions}
        />

        <LocationField search={search} />

        <SearchField
          label={search.budgetLabel}
          icon={CalendarDays}
          value={search.budgetMax}
          onChange={search.setBudgetMax}
          placeholder="Sans limite"
          options={search.budgetOptions}
        />
      </div>
      <Button type="submit" size="lg" className="mt-1 h-11 w-full rounded-[16px] bg-baobab text-white hover:bg-baobab-900">
        <Search aria-hidden />
        Rechercher
      </Button>
    </form>
  );
}
