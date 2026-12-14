import { LocateFixed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/NativeSelect";
import { FieldError } from "@/components/ui/FieldError";
import { FormField } from "@/components/ui/FormField";
import { Switch } from "@/components/ui/Switch";
import { PropertyIllustration } from "@/components/brand/PropertyIllustration";
import { illustrationForType } from "@/components/brand/illustrationKind";
import DynamicForm from "@/components/form/DynamicForm";
import { CarteChoix, Compteur, IntituleGroupe } from "./ChampsAnnonce";
import type { AnnonceForm } from "./useAnnonceForm";
import { CHOIX_USAGE, USAGES_BIEN } from "@/lib/usage";

// Étapes 1 à 3 : type de bien, localisation, caractéristiques.

export function EtapeType({ form }: { form: AnnonceForm }) {
  const { v, listes, erreurs, choisirType, choisirUsage, usageVerrouille, verificationType } = form;
  return (
    <div className="space-y-8">
      <section>
        <IntituleGroupe>Que souhaitez-vous faire de ce bien ?</IntituleGroupe>
        <div className="grid gap-3 sm:grid-cols-3">
          {USAGES_BIEN.map((usage) => (
            <CarteChoix
              key={usage}
              selectionne={v.usage === usage}
              disabled={usageVerrouille && usage !== v.usage}
              onClick={() => choisirUsage(usage)}
              className="flex-col items-start gap-1 px-4 py-4 text-left"
            >
              <span className="text-title font-semibold text-encre">{CHOIX_USAGE[usage].titre}</span>
              <span className="text-body-m text-texte2">{CHOIX_USAGE[usage].description}</span>
            </CarteChoix>
          ))}
        </div>
        {usageVerrouille && (
          <p className="mt-2 text-caption text-texte2">Ce bien a un bail en cours : son usage ne peut pas changer avant la fin du bail.</p>
        )}
        {erreurs.usage && <FieldError id="erreur-usage">{erreurs.usage}</FieldError>}
      </section>

      <section>
        <IntituleGroupe>Type de bien</IntituleGroupe>
        {!v.usage && <p className="text-body-m text-texte2">Choisissez d'abord ce que vous souhaitez faire du bien.</p>}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {listes.typesDeLUsage.map((type) => (
            <CarteChoix
              key={type.id}
              selectionne={v.typeLogement?.id === type.id}
              disabled={verificationType}
              onClick={() => choisirType(type)}
              className="flex-col overflow-hidden"
            >
              <span className="block aspect-[4/3] w-full">
                <PropertyIllustration kind={illustrationForType(type.slug)} />
              </span>
              <span className="px-4 py-3 text-title font-semibold text-encre">{type.nom}</span>
            </CarteChoix>
          ))}
        </div>
        {erreurs.type && <FieldError id="erreur-type">{erreurs.type}</FieldError>}
      </section>
    </div>
  );
}

export function EtapeLocalisation({ form }: { form: AnnonceForm }) {
  const { v, maj, listes, erreurs, utiliserMaPosition, geolocalisation } = form;
  return (
    <div className="space-y-5">
      <div>
        <Button type="button" variant="outline" onClick={utiliserMaPosition} disabled={geolocalisation.enCours} className="w-full sm:w-auto">
          <LocateFixed aria-hidden className="size-5" />
          {geolocalisation.enCours ? "Recherche de votre position…" : "Utiliser ma position"}
        </Button>
        <p className="mt-2 text-caption text-texte2" aria-live="polite">
          {geolocalisation.erreur ??
            (v.positionGps
              ? "Lieu rempli depuis votre position. Vérifiez-le, il reste modifiable."
              : "Vous êtes dans le bien ? Remplissez le pays, la région, la ville et le quartier en un geste.")}
        </p>
      </div>
      <FormField label="Pays" error={erreurs.pays}>
        <NativeSelect
          value={v.pays?.id ?? ""}
          onChange={(e) =>
            maj({ pays: listes.pays.find((p) => p.id === e.target.value) ?? null, region: null, ville: null, quartier: null, positionGps: null })
          }
        >
          <option value="">Choisir un pays</option>
          {listes.pays.map((p) => (
            <option key={p.id} value={p.id}>{p.nom}</option>
          ))}
        </NativeSelect>
      </FormField>
      <FormField
        label="Région"
        error={erreurs.region ?? (listes.regionsErreur ? "Les régions n'ont pas pu être chargées." : undefined)}
      >
        <NativeSelect
          value={v.region?.id ?? ""}
          disabled={!v.pays || listes.regionsChargement}
          onChange={(e) =>
            maj({ region: listes.regions.find((x) => x.id === e.target.value) ?? null, ville: null, quartier: null, latitude: null, longitude: null, positionGps: null })
          }
        >
          <option value="">{v.pays ? "Choisir une région" : "Choisissez d'abord le pays"}</option>
          {listes.regions.map((x) => (
            <option key={x.id} value={x.id}>{x.nom}</option>
          ))}
        </NativeSelect>
      </FormField>

      <FormField label="Ville / commune" error={erreurs.ville ?? (listes.villesErreur ? "Les villes n'ont pas pu être chargées." : undefined)}>
        <NativeSelect
          value={v.ville?.id ?? ""}
          disabled={!v.region || listes.villesChargement}
          onChange={(e) =>
            maj({ ville: listes.villes.find((x) => x.id === e.target.value) ?? null, quartier: null, latitude: null, longitude: null, positionGps: null })
          }
        >
          <option value="">{v.region ? "Choisir une ville / commune" : "Choisissez d'abord la région"}</option>
          {listes.villes.map((x) => (
            <option key={x.id} value={x.id}>{x.nom}</option>
          ))}
        </NativeSelect>
      </FormField>
      {listes.villesErreur && <BoutonRecharger onClick={listes.rechargerVilles} />}

      <FormField
        label="Quartier / localité"
        hint="(facultatif)"
        error={erreurs.quartier ?? (listes.quartiersErreur ? "Les quartiers n'ont pas pu être chargés." : undefined)}
      >
        <NativeSelect
          value={v.quartier?.id ?? ""}
          disabled={!v.ville || listes.quartiersChargement}
          onChange={(e) => {
            const quartier = listes.quartiers.find((q) => q.id === e.target.value) ?? null;
            maj({ quartier, latitude: quartier?.latitude ?? null, longitude: quartier?.longitude ?? null, positionGps: null });
          }}
        >
          <option value="">
            {!v.ville ? "Choisissez d'abord la ville / commune" : listes.quartiers.length ? "Choisir un quartier / une localité" : "Aucun quartier répertorié"}
          </option>
          {listes.quartiers.map((q) => (
            <option key={q.id} value={q.id}>{q.nom}</option>
          ))}
        </NativeSelect>
      </FormField>
      {listes.quartiersErreur && <BoutonRecharger onClick={listes.rechargerQuartiers} />}
      <FormField label="Adresse" hint="(facultatif)" help="Elle sert à placer le bien sur la carte, elle n'est pas affichée en entier.">
        <Input value={v.adresse} onChange={(e) => maj({ adresse: e.target.value })} placeholder="12 rue de Thiong" />
      </FormField>
      <FormField label="Point de repère" hint="(facultatif)">
        <Input value={v.pointRepere} onChange={(e) => maj({ pointRepere: e.target.value })} placeholder="En face de la pharmacie" />
      </FormField>
    </div>
  );
}

const PIECES = [
  { cle: "nbChambres", label: "Chambres" },
  { cle: "nbSdb", label: "Salles de bain" },
  { cle: "nbSalons", label: "Salons" },
  { cle: "nbCuisines", label: "Cuisines" },
  { cle: "nbWc", label: "Toilettes" },
] as const;

const OPTIONS = [
  { cle: "meuble", label: "Meublé" },
  { cle: "parking", label: "Avec parking" },
  { cle: "ascenseur", label: "Avec ascenseur" },
  { cle: "fumeurs", label: "Fumeurs acceptés" },
  { cle: "animaux", label: "Animaux acceptés" },
] as const;

export function EtapeCaracteristiques({ form }: { form: AnnonceForm }) {
  const { v, maj, champsSysteme, surfaceObligatoire, erreurs, erreursChamps, setErreursChamps } = form;
  if (!v.typeLogement) {
    return <p className="text-body-l text-texte2">Choisissez d'abord le type de bien à l'étape 1.</p>;
  }
  const pieces = PIECES.filter((p) => champsSysteme.has(p.cle));
  const options = OPTIONS.filter((o) => champsSysteme.has(o.cle));

  return (
    <div className="space-y-8">
      {v.usage === "EVENEMENTIEL" && (
        <FormField label="Capacité d'accueil" help="Nombre maximal de personnes : les demandes au-delà sont refusées." error={erreurs.capacite}>
          <div className="relative">
            <Input
              inputMode="numeric"
              value={v.capaciteAccueil}
              onChange={(e) => maj({ capaciteAccueil: e.target.value.replace(/\D/g, "").slice(0, 6) })}
              className="pr-28"
            />
            <span aria-hidden className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-body-l text-texte2">personnes</span>
          </div>
        </FormField>
      )}

      {(champsSysteme.has("surface") || champsSysteme.has("etage")) && (
        <div className="grid grid-cols-2 gap-4">
          {champsSysteme.has("surface") && (
            <FormField label="Surface habitable" hint={surfaceObligatoire ? undefined : "(facultatif)"} error={erreurs.surface}>
              <div className="relative">
                <Input inputMode="numeric" value={v.surface} onChange={(e) => maj({ surface: e.target.value.replace(/\D/g, "") })} className="pr-12" />
                <span aria-hidden className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-body-l text-texte2">m²</span>
              </div>
            </FormField>
          )}
          {champsSysteme.has("etage") && (
            <FormField label="Étage" help="0 pour le rez-de-chaussée">
              <Input inputMode="numeric" value={v.etage} onChange={(e) => maj({ etage: e.target.value.replace(/\D/g, "") })} />
            </FormField>
          )}
        </div>
      )}

      {pieces.length > 0 && (
        <section>
          <IntituleGroupe>Pièces</IntituleGroupe>
          {pieces.map(({ cle, label }) => (
            <Compteur key={cle} label={label} valeur={v[cle]} onChange={(valeur) => form.majChamp(cle, valeur)} />
          ))}
        </section>
      )}

      {options.length > 0 && (
        <section>
          <IntituleGroupe>Le logement est…</IntituleGroupe>
          <div className="divide-y divide-filet">
            {options.map(({ cle, label }) => (
              <Switch
                key={cle}
                label={label}
                checked={v[cle]}
                onChange={(valeur) => form.majChamp(cle, valeur)}
                className="flex min-h-[64px] w-full justify-between"
              />
            ))}
          </div>
        </section>
      )}

      {form.champsPersonnalises.length > 0 && (
        <section>
          <IntituleGroupe>Informations propres à ce type de bien</IntituleGroupe>
          <DynamicForm
            champs={form.champsPersonnalises}
            values={v.champsValeurs}
            errors={erreursChamps}
            loading={form.champsChargement}
            onChange={(champId, valeur) => {
              maj({ champsValeurs: { ...v.champsValeurs, [champId]: valeur } });
              if (erreursChamps[champId]) {
                setErreursChamps(Object.fromEntries(Object.entries(erreursChamps).filter(([id]) => id !== champId)));
              }
            }}
          />
        </section>
      )}

      {champsSysteme.size === 0 && form.champsPersonnalises.length === 0 && !form.champsChargement && (
        <p className="text-body-l text-texte2">Aucune caractéristique à renseigner pour ce type de bien.</p>
      )}
    </div>
  );
}

function BoutonRecharger({ onClick }: { onClick: () => void }) {
  return (
    <Button type="button" variant="link" onClick={onClick} className="-mt-3">
      Réessayer le chargement
    </Button>
  );
}
