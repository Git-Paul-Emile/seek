import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { EvolutionMensuelle } from "@/components/charts/EvolutionMensuelle";

const TITRE = "Loyers encaissés, 12 derniers mois";

export function EncaissementsChart({ data }: { data: { mois: string; montant: number }[] }) {
  const maximum = Math.max(...data.map(({ montant }) => montant), 0);
  const points = data.map(({ mois, montant }) => ({
    mois,
    label: format(new Date(`${mois}-01T00:00:00`), "MMM yy", { locale: fr }),
    montant,
  }));

  return (
    <section aria-label={TITRE} className="min-w-0 rounded-card border border-filet bg-white p-6">
      <h2 className="mb-5 font-display text-h3 font-bold text-encre">{TITRE}</h2>
      {maximum > 0 ? (
        <EvolutionMensuelle data={points} />
      ) : (
        <p className="flex h-[240px] items-center justify-center rounded-control bg-surface px-6 text-center text-body-m text-texte2">
          Aucun loyer encaissé sur les 12 derniers mois.
        </p>
      )}
    </section>
  );
}
