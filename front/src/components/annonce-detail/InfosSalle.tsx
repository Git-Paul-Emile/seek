import { CalendarDays, Users } from "lucide-react";
import type { Bien } from "@/api/bien";
import { useSalle } from "@/hooks/useSalle";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatFcfa } from "@/lib/fcfa";
import { DISPONIBILITE_SALLE, disponibiliteAffichee, jourLisible } from "@/lib/disponibiliteSalle";
import { jourDansFuseau, libellePlage } from "@/lib/heureSalle";

// Espace événementiel sur la fiche publique : disponibilité, capacité et tarifs fixés par le propriétaire.
// Le visiteur contacte le propriétaire ; la location se règle directement avec lui, hors de Seek.

export function InfosSalle({ bien }: { bien: Bien }) {
  const { data, isLoading, isError } = useSalle(bien.id);

  if (isLoading) return <div className="h-40 animate-pulse rounded-card bg-surface" aria-label="Chargement des informations de la salle" />;
  if (isError || !data) return null;

  const { statut, disponibleLe } = disponibiliteAffichee(data.disponibilite, jourDansFuseau(new Date(), data.fuseauHoraire));
  const disponible = statut === "DISPONIBLE";

  return (
    <section aria-labelledby="salle-titre" className="space-y-5">
      <h2 id="salle-titre" className="text-h2 font-bold text-encre">
        La salle
      </h2>

      <div className={`flex gap-4 rounded-card p-5 ${disponible ? "bg-baobab-100" : "bg-soleil-100"}`}>
        <CalendarDays aria-hidden className="size-5 shrink-0 text-encre" strokeWidth={1.75} />
        <div className="space-y-1">
          <StatusBadge tone={DISPONIBILITE_SALLE[statut].tone}>{DISPONIBILITE_SALLE[statut].label}</StatusBadge>
          <p className="text-body-l font-bold text-encre">
            {disponible || !disponibleLe ? "Salle disponible" : `Disponible à partir du ${jourLisible(disponibleLe)}`}
          </p>
          <p className="text-body-m text-encre">Contactez le propriétaire pour vérifier la date de votre événement.</p>
        </div>
      </div>

      {data.capaciteAccueil && (
        <p className="inline-flex items-center gap-2 text-body-l text-encre">
          <Users aria-hidden className="size-5 text-baobab" strokeWidth={1.75} />
          Jusqu'à {data.capaciteAccueil.toLocaleString("fr-FR")} personnes
        </p>
      )}

      {data.tarifs.length > 0 && (
        <div>
          <h3 className="mb-2 text-body-l font-bold text-encre">Tarifs</h3>
          <ul className="divide-y divide-filet rounded-card border border-filet">
            {data.tarifs.map((tarif) => (
              <li key={tarif.id} className="grid grid-cols-[1fr_auto] items-baseline gap-3 p-4">
                <div className="min-w-0">
                  <p className="text-body-l font-semibold text-encre">{tarif.libelle}</p>
                  <p className="text-body-m text-texte2">
                    {libellePlage(tarif.heureDebut, tarif.heureFin)}
                    {tarif.mode === "HEURE" && tarif.dureeMinHeures ? `, ${tarif.dureeMinHeures} h minimum` : ""}
                  </p>
                </div>
                <p className="text-body-l font-bold text-encre">
                  {formatFcfa(tarif.montant)}
                  {tarif.mode === "HEURE" && <span className="text-body-m font-normal text-texte2"> / heure</span>}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
