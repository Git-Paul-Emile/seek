import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { Salle, StatutDisponibiliteSalle } from "@/api/salle";
import { useEnregistrerDisponibiliteSalle, useGestionSalle } from "@/hooks/useSalle";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { messageErreurApi } from "@/lib/erreurApi";
import { cn } from "@/lib/utils";
import { DISPONIBILITE_SALLE, disponibiliteAffichee, jourLisible } from "@/lib/disponibiliteSalle";
import { jourDansFuseau } from "@/lib/heureSalle";
import { TarifsSalle } from "./TarifsSalle";

// Espace événementiel côté propriétaire : disponibilité affichée aux visiteurs et grille tarifaire.
// Les visiteurs contactent le propriétaire ; Seek n'enregistre aucune réservation.

const STATUTS: StatutDisponibiliteSalle[] = ["DISPONIBLE", "RESERVEE", "EN_MAINTENANCE"];

function Bloc({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <section aria-label={titre} className="rounded-card bg-white p-5 lg:p-6">
      <h2 className="mb-4 font-display text-h3 font-bold text-encre">{titre}</h2>
      {children}
    </section>
  );
}

/** Lendemain d'un jour « AAAA-MM-JJ » : la date de retour doit être après aujourd'hui. */
const lendemain = (jour: string) => {
  const [annee, mois, date] = jour.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(annee, mois - 1, date + 1)).toISOString().slice(0, 10);
};

function Disponibilite({ bienId, salle }: { bienId: string; salle: Salle }) {
  const aujourdhui = jourDansFuseau(new Date(), salle.fuseauHoraire);
  const actuelle = disponibiliteAffichee(salle.disponibilite, aujourdhui);
  const [statut, setStatut] = useState<StatutDisponibiliteSalle>(actuelle.statut);
  const [date, setDate] = useState(actuelle.disponibleLe ?? "");
  const enregistrer = useEnregistrerDisponibiliteSalle(bienId);

  useEffect(() => {
    setStatut(actuelle.statut);
    setDate(actuelle.disponibleLe ?? "");
  }, [actuelle.statut, actuelle.disponibleLe]);

  const avecDate = statut !== "DISPONIBLE";
  const dateManquante = avecDate && !date;

  const soumettre = () =>
    enregistrer.mutate(statut === "DISPONIBLE" ? { statut } : { statut, disponibleLe: date }, {
      onSuccess: () => toast.success("Disponibilité enregistrée"),
      onError: (error) => toast.error(messageErreurApi(error, "La disponibilité n'a pas pu être enregistrée. Réessayez.")),
    });

  return (
    <div className="space-y-4">
      <p className="flex flex-wrap items-center gap-2 text-body-m text-texte2">
        Affiché aux visiteurs :
        <StatusBadge tone={DISPONIBILITE_SALLE[actuelle.statut].tone}>{DISPONIBILITE_SALLE[actuelle.statut].label}</StatusBadge>
        {actuelle.disponibleLe && <span>jusqu'au {jourLisible(actuelle.disponibleLe)} exclu</span>}
      </p>

      <fieldset>
        <legend className="mb-2 text-body-m font-semibold text-encre">État de la salle</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {STATUTS.map((valeur) => (
            <label
              key={valeur}
              className={cn(
                "flex cursor-pointer items-center gap-3 rounded-control border p-3 text-body-m text-encre",
                statut === valeur ? "border-baobab bg-baobab-100" : "border-filet",
              )}
            >
              <input
                type="radio"
                name={`disponibilite-${bienId}`}
                value={valeur}
                checked={statut === valeur}
                onChange={() => setStatut(valeur)}
                className="size-4 accent-baobab"
              />
              {DISPONIBILITE_SALLE[valeur].label}
            </label>
          ))}
        </div>
      </fieldset>

      {avecDate && (
        <FormField label="Disponible à partir du" error={dateManquante ? "Indiquez quand la salle redevient disponible." : undefined}>
          <Input type="date" min={lendemain(aujourdhui)} value={date} onChange={(e) => setDate(e.target.value)} className="sm:max-w-60" />
        </FormField>
      )}
      {avecDate && (
        <p className="text-caption text-texte2">Ce jour-là, la salle repasse automatiquement en « Disponible ».</p>
      )}

      <div className="grid sm:justify-end">
        <Button type="button" onClick={soumettre} disabled={enregistrer.isPending || dateManquante}>
          {enregistrer.isPending && <Loader2 aria-hidden className="animate-spin" />}
          Enregistrer la disponibilité
        </Button>
      </div>
    </div>
  );
}

export function GestionSalle({ bienId }: { bienId: string }) {
  const { data, isLoading, isError } = useGestionSalle(bienId);

  if (isLoading) return <div className="h-40 animate-pulse rounded-card bg-surface" aria-label="Chargement de la salle" />;
  if (isError || !data) {
    return <p className="rounded-card bg-white p-5 text-body-m text-texte2">La gestion de la salle n'a pas pu être chargée.</p>;
  }

  return (
    <div className="space-y-5">
      <Bloc titre="Disponibilité">
        <Disponibilite bienId={bienId} salle={data} />
      </Bloc>
      <Bloc titre="Tarifs">
        <TarifsSalle bienId={bienId} tarifs={data.tarifs} />
        <p className="mt-3 text-caption text-texte2">
          Les visiteurs vous contactent depuis l'annonce ; la location et son paiement se règlent directement avec vous.
        </p>
      </Bloc>
    </div>
  );
}
