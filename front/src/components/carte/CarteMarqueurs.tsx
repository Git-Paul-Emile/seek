import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { Bien } from "@/api/bien";
import { PropertyIllustration } from "@/components/brand/PropertyIllustration";
import { illustrationForType } from "@/components/brand/illustrationKind";
import { formatFcfa, formatFcfaCourt, libelleFrequence } from "@/lib/fcfa";
import { cn } from "@/lib/utils";

// Marqueur de prix et aperçu d'annonce de la carte (planche « Recherche et carte »).

export type BienCarte = Bien & { latitude: number; longitude: number };

export function MarqueurPrix({ bien, actif, vu }: { bien: BienCarte; actif: boolean; vu: boolean }) {
  const premium = Boolean(bien.estMisEnAvant);
  return (
    <span
      className={cn(
        "relative inline-flex items-center gap-1 whitespace-nowrap rounded-marker border border-filet px-2.5 py-1.5 text-caption font-bold transition-transform duration-hover",
        actif && "scale-110 bg-baobab text-white",
        !actif && premium && "bg-soleil text-encre",
        !actif && !premium && vu && "bg-surface text-texte2",
        !actif && !premium && !vu && "bg-white text-encre",
      )}
    >
      {bien.prix !== null ? formatFcfaCourt(bien.prix) : "Prix ?"}
    </span>
  );
}

export function ApercuBien({ bien, actif, vu }: { bien: BienCarte; actif: boolean; vu: boolean }) {
  const [reduit, setReduit] = useState(false);
  const frequence = libelleFrequence(bien.frequencePaiement);
  const details = [bien.quartier ?? bien.ville, bien.nbChambres ? `${bien.nbChambres} ch.` : null, bien.surface ? `${bien.surface} m²` : null]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="flex flex-col items-center gap-2">
      {!reduit && (
        <div className="relative">
          <Link
            to={`/annonce/${bien.id}`}
            className="flex w-[280px] gap-3 rounded-card border border-filet bg-white p-2 text-left shadow-sm"
            onClick={(event) => event.stopPropagation()}
          >
            <span className="size-20 shrink-0 overflow-hidden rounded-control bg-surface">
              {bien.photos[0] ? (
                <img src={bien.photos[0]} alt="" className="h-full w-full object-cover" />
              ) : (
                <PropertyIllustration kind={illustrationForType(bien.typeLogement?.slug)} />
              )}
            </span>
            <span className="min-w-0 py-1">
              {bien.prix !== null && (
                <span className="block text-body-m font-extrabold text-encre">
                  {formatFcfa(bien.prix)}
                  {frequence && <span className="font-normal text-texte2"> / {frequence}</span>}
                </span>
              )}
              <span className="block truncate text-body-m text-encre">{bien.titre ?? "Annonce"}</span>
              <span className="block truncate text-caption text-texte2">{details}</span>
            </span>
          </Link>
          <button
            type="button"
            aria-label={`Réduire l’aperçu de ${bien.titre ?? "l’annonce"}`}
            aria-expanded="true"
            onClick={(event) => {
              event.stopPropagation();
              setReduit(true);
            }}
            className="absolute -right-2 -top-2 flex size-8 items-center justify-center rounded-full border border-filet bg-white text-encre shadow-sm hover:bg-surface"
          >
            <ChevronDown aria-hidden className="size-4" />
          </button>
        </div>
      )}
      <div className="flex items-center gap-1.5">
        <MarqueurPrix bien={bien} actif={actif} vu={vu} />
        {reduit && (
          <button
            type="button"
            aria-label={`Afficher l’aperçu de ${bien.titre ?? "l’annonce"}`}
            aria-expanded="false"
            onClick={(event) => {
              event.stopPropagation();
              setReduit(false);
            }}
            className="flex size-8 items-center justify-center rounded-full border border-filet bg-white text-encre shadow-sm hover:bg-surface"
          >
            <ChevronUp aria-hidden className="size-4" />
          </button>
        )}
      </div>
    </div>
  );
}
