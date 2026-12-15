import { Link } from "react-router-dom";
import { ArrowRight, CalendarClock, Layers, Receipt, Wallet, type LucideIcon } from "lucide-react";
import { useResumeCharges } from "@/hooks/useCharges";
import { formatFcfa, formatMontant } from "@/lib/fcfa";

// Indicateurs « Gestion des charges » du tableau de bord : totaux estimés des charges actives,
// services actifs, échéances proches et répartition mensuelle par catégorie.

const CARTE = "rounded-[18px] border border-filet bg-white p-4 shadow-[0_3px_14px_rgba(12,31,24,0.05)] sm:p-5";

function Indicateur({ icone: Icon, titre, valeur, unite, note }: { icone: LucideIcon; titre: string; valeur: string; unite?: string; note?: string }) {
  return (
    <div className={CARTE}>
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-baobab-100 text-baobab">
          <Icon aria-hidden className="size-5" strokeWidth={1.9} />
        </span>
        <h3 className="text-body-m font-medium text-encre">{titre}</h3>
      </div>
      <p className="mt-2 font-display text-[30px] font-bold leading-9 tabular-nums text-encre">{valeur}</p>
      {unite && <p className="text-body-m text-texte2">{unite}</p>}
      {note && <p className="mt-1 text-caption text-texte2">{note}</p>}
    </div>
  );
}

export function IndicateursCharges() {
  const { data, isLoading, isError } = useResumeCharges();

  return (
    <section aria-labelledby="titre-charges" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="titre-charges" className="font-display text-h3 font-bold text-encre">Gestion des charges</h2>
          {data && <p className="text-caption text-texte2">Montants estimés à partir des charges actives ({data.convention}).</p>}
        </div>
        <Link to="/admin/charges" className="inline-flex items-center gap-1 text-body-m font-semibold text-baobab hover:underline">
          Gérer les charges <ArrowRight aria-hidden className="size-4" />
        </Link>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Chargement des charges">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-[142px] animate-pulse rounded-[18px] bg-surface" />)}
        </div>
      ) : isError || !data ? (
        <p className={`${CARTE} text-body-m text-texte2`}>Les charges n'ont pas pu être chargées.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Indicateur icone={Wallet} titre="Charges mensuelles estimées" valeur={formatMontant(data.totauxEstimes.MOIS)} unite="FCFA" />
            <Indicateur icone={Receipt} titre="Charges annuelles estimées" valeur={formatMontant(data.totauxEstimes.ANNEE)} unite="FCFA" />
            <Indicateur icone={Layers} titre="Services actifs" valeur={String(data.servicesActifs)} />
            <Indicateur
              icone={CalendarClock}
              titre="Prochaines échéances"
              valeur={String(data.prochainesEcheances.nombre)}
              note={`Dans les ${data.prochainesEcheances.horizonJours} prochains jours`}
            />
          </div>

          <div className={CARTE}>
            <h3 className="mb-4 font-display text-title font-bold text-encre">Répartition des charges</h3>
            {data.repartition.length === 0 ? (
              <p className="rounded-xl bg-surface px-4 py-5 text-body-m text-texte2">Aucune charge active.</p>
            ) : (
              <ul className="space-y-3">
                {data.repartition.map(({ categorie, mensuel, partPourMille }) => (
                  <li key={categorie.id} className="grid grid-cols-[minmax(96px,32%)_minmax(48px,1fr)_auto] items-center gap-3 text-body-m">
                    <span className="truncate text-encre">{categorie.nom}</span>
                    <span aria-hidden className="h-2.5 overflow-hidden rounded-full bg-surface">
                      <span className="block h-full rounded-full bg-baobab" style={{ width: `${partPourMille / 10}%` }} />
                    </span>
                    <span className="text-right font-semibold tabular-nums text-encre">
                      {formatFcfa(mensuel)}
                      <span className="ml-1 text-caption font-normal text-texte2">/ mois</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {data.fraisVersements.anneeEnCours > 0 && (
              <p className="mt-4 border-t border-filet pt-3 text-body-m text-texte2">
                Frais de versement des loyers payés cette année : <strong className="text-encre">{formatFcfa(data.fraisVersements.anneeEnCours)}</strong>.
                Leur moyenne mensuelle est comprise dans les charges estimées.
              </p>
            )}
            {data.ponctuelles.nombreAnnee > 0 && (
              <p className="mt-4 border-t border-filet pt-3 text-body-m text-texte2">
                Dépenses ponctuelles de l'année : <strong className="text-encre">{formatFcfa(data.ponctuelles.anneeEnCours)}</strong>{" "}
                ({data.ponctuelles.nombreAnnee}), hors charges récurrentes.
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
