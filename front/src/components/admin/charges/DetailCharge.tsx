import type { EtatHistorise, EvenementHistorique, MontantPeriode, Periode } from "@/api/charge";
import { useCharge } from "@/hooks/useCharges";
import { SheetDialog } from "@/components/ui/SheetDialog";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatFcfa } from "@/lib/fcfa";
import { formatIlYA, jourLisible } from "@/lib/dates";
import { LIBELLE_PERIODE, LIBELLE_PERIODICITE, PAR_PERIODE, PERIODES, STATUT_CHARGE, libelleDelai } from "@/lib/charges";

// Fiche d'une charge : informations, coût sur chaque période (saisi ou estimé) et historique des modifications.

const LIBELLE_ACTION: Record<EvenementHistorique["action"], string> = {
  CREATION: "Création",
  MODIFICATION: "Modification",
  RESILIATION: "Résiliation",
};

const LIBELLE_CHAMP: Record<keyof EtatHistorise, string> = {
  nom: "Nom",
  description: "Description",
  categorie: "Catégorie",
  fournisseur: "Fournisseur",
  montant: "Montant",
  periodicite: "Périodicité",
  dateDebut: "Date de début",
  prochaineEcheance: "Prochaine échéance",
  dateFin: "Date de fin",
  statut: "Statut",
};

const valeurLisible = (champ: keyof EtatHistorise, valeur: EtatHistorise[keyof EtatHistorise]): string => {
  if (valeur === null || valeur === "") return "vide";
  if (champ === "montant") return formatFcfa(Number(valeur));
  if (champ === "periodicite") return LIBELLE_PERIODICITE[valeur as EtatHistorise["periodicite"]];
  if (champ === "statut") return STATUT_CHARGE[valeur as EtatHistorise["statut"]].label;
  if (champ === "dateDebut" || champ === "prochaineEcheance" || champ === "dateFin") return jourLisible(String(valeur));
  return String(valeur);
};

/** Champs qui ont changé entre deux états. */
const changements = ({ avant, apres }: EvenementHistorique) =>
  avant
    ? (Object.keys(LIBELLE_CHAMP) as (keyof EtatHistorise)[])
        .filter((champ) => avant[champ] !== apres[champ])
        .map((champ) => `${LIBELLE_CHAMP[champ]} : ${valeurLisible(champ, avant[champ])} → ${valeurLisible(champ, apres[champ])}`)
    : [];

function Ligne({ libelle, children }: { libelle: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[150px_1fr] gap-3 py-2">
      <dt className="text-body-m text-texte2">{libelle}</dt>
      <dd className="text-body-m text-encre">{children}</dd>
    </div>
  );
}

export function MontantEquivalent({ valeur }: { valeur: MontantPeriode }) {
  return valeur.estime ? (
    <span title="Estimé par conversion">
      <span aria-hidden>≈ </span>
      {formatFcfa(valeur.montant)}
      <span className="sr-only"> (estimé)</span>
    </span>
  ) : (
    <span className="font-semibold">{formatFcfa(valeur.montant)}</span>
  );
}

export function DetailCharge({ chargeId, onClose }: { chargeId: string; onClose: () => void }) {
  const { data: charge, isLoading, isError } = useCharge(chargeId);

  return (
    <SheetDialog open onOpenChange={(ouvert) => !ouvert && onClose()} title={charge?.nom ?? "Charge"} description={charge?.fournisseur}>
      {isLoading ? (
        <div className="h-40 animate-pulse rounded-card bg-surface" aria-label="Chargement de la charge" />
      ) : isError || !charge ? (
        <p className="text-body-m text-texte2">La charge n'a pas pu être chargée.</p>
      ) : (
        <div className="space-y-6">
          <dl className="divide-y divide-filet">
            <Ligne libelle="Statut">
              <StatusBadge tone={STATUT_CHARGE[charge.statut].tone}>{STATUT_CHARGE[charge.statut].label}</StatusBadge>
              {charge.periodicite !== "PONCTUELLE" && (
                <span className="ml-2 text-caption text-texte2">{charge.estActive ? "comptée dans les totaux" : "hors des totaux"}</span>
              )}
            </Ligne>
            <Ligne libelle="Catégorie">{charge.categorie.nom}</Ligne>
            {charge.description && <Ligne libelle="Description">{charge.description}</Ligne>}
            <Ligne libelle="Montant saisi">
              <strong>{formatFcfa(charge.montant)}</strong>{" "}
              {charge.periodicite === "PONCTUELLE" ? "(dépense ponctuelle)" : PAR_PERIODE[charge.periodicite as Periode]}
            </Ligne>
            <Ligne libelle={charge.periodicite === "PONCTUELLE" ? "Date de la dépense" : "Début"}>{jourLisible(charge.dateDebut)}</Ligne>
            {charge.prochaineEcheance && (
              <Ligne libelle="Prochaine échéance">
                {jourLisible(charge.prochaineEcheance)}
                {charge.joursAvantEcheance !== null && <span className="text-texte2"> ({libelleDelai(charge.joursAvantEcheance)})</span>}
              </Ligne>
            )}
            {charge.dateFin && <Ligne libelle="Fin">{jourLisible(charge.dateFin)}</Ligne>}
          </dl>

          {charge.equivalents && (
            <section aria-labelledby="titre-couts">
              <h3 id="titre-couts" className="mb-2 font-display text-title font-bold text-encre">Coût par période</h3>
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {PERIODES.map((periode) => (
                  <div key={periode} className="rounded-control bg-surface p-3">
                    <dt className="text-caption text-texte2">{LIBELLE_PERIODE[periode]}</dt>
                    <dd className="mt-0.5 text-body-m tabular-nums text-encre">
                      <MontantEquivalent valeur={charge.equivalents![periode]} />
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 text-caption text-texte2">En gras : montant saisi. ≈ : estimé par conversion (1 an = 365 jours = 52 semaines = 12 mois).</p>
            </section>
          )}

          <section aria-labelledby="titre-historique">
            <h3 id="titre-historique" className="mb-2 font-display text-title font-bold text-encre">Historique</h3>
            <ol className="space-y-3">
              {charge.historique.map((evenement) => {
                const details = changements(evenement);
                return (
                  <li key={evenement.id} className="rounded-control border border-filet p-3">
                    <p className="text-body-m font-semibold text-encre">
                      {LIBELLE_ACTION[evenement.action]}
                      <span className="font-normal text-texte2"> {formatIlYA(evenement.createdAt)}{evenement.adminEmail && `, par ${evenement.adminEmail}`}</span>
                    </p>
                    {details.length > 0 && (
                      <ul className="mt-1 space-y-0.5 text-caption text-texte2">
                        {details.map((detail) => <li key={detail}>{detail}</li>)}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      )}
    </SheetDialog>
  );
}
