import type { BailResume } from "@/api/locataire";
import { PropertyIllustration } from "@/components/brand/PropertyIllustration";
import { illustrationForType } from "@/components/brand/illustrationKind";
import { StatusBadge } from "@/components/ui/StatusBadge";

// « Mon logement » : photo de couverture de l'annonce ou illustration par défaut (planche 34).

const LIBELLES_STATUT: Partial<Record<BailResume["statut"], string>> = {
  ACTIF: "Bail actif",
  EN_PREAVIS: "En préavis",
  EN_RENOUVELLEMENT: "En renouvellement",
};

export function CarteLogement({ bail }: { bail: BailResume }) {
  const { titre, quartier, ville, photos } = bail.bien ?? {};
  const cover = photos?.[0];
  const localisation = [quartier, ville].filter(Boolean).join(", ");
  return (
    <section aria-labelledby="titre-logement" className="flex items-center gap-5 rounded-sheet bg-white p-4 lg:p-6">
      <div className="aspect-[3/4] w-28 shrink-0 overflow-hidden rounded-t-full rounded-b-card lg:w-32">
        {cover ? (
          <img src={cover} alt={titre ?? "Logement"} className="size-full object-cover" />
        ) : (
          <PropertyIllustration kind={illustrationForType(titre)} />
        )}
      </div>
      <div className="min-w-0">
        <h2 id="titre-logement" className="font-display text-h3 font-bold text-encre">
          {titre || localisation || "Logement"}
        </h2>
        {titre && localisation && <p className="mt-1 text-body-m text-texte2">{localisation}</p>}
        <StatusBadge tone={bail.statut === "ACTIF" ? "positif" : "attente"} className="mt-3">
          {LIBELLES_STATUT[bail.statut] ?? "Bail actif"}
        </StatusBadge>
      </div>
    </section>
  );
}
