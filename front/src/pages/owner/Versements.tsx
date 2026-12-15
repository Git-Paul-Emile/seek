import { useState } from "react";
import { Loader2, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { useConfirmerCodeVersement, useDemanderCodeVersement, useMesVersements, useMonCompteVersement, useReseauxMobileMoney } from "@/hooks/useVersements";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/NativeSelect";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatDateLongue } from "@/lib/dates";
import { formatFcfa } from "@/lib/fcfa";
import { messageErreurApi } from "@/lib/erreurApi";
import { STATUT_VERSEMENT, numeroLisible } from "@/lib/versements";

// Mes versements : le numéro Mobile Money où Seek envoie les loyers payés en ligne, et l'historique des envois.
// Le numéro n'est enregistré qu'après la saisie du code reçu par SMS sur ce numéro.

function FormulaireNumero({ onTermine }: { onTermine?: () => void }) {
  const { data: reseaux = [], isLoading: chargementReseaux, isError: erreurReseaux } = useReseauxMobileMoney();
  const { data: monCompte } = useMonCompteVersement();
  const demander = useDemanderCodeVersement();
  const confirmer = useConfirmerCodeVersement();
  const [reseau, setReseau] = useState("");
  const [numero, setNumero] = useState("");
  const [code, setCode] = useState("");
  const enAttente = monCompte?.verificationEnCours;

  const envoyerCode = () =>
    demander.mutate(
      { reseau, numero },
      {
        onSuccess: (resultat) => {
          toast.success(`Code envoyé par SMS au ${numeroLisible(resultat.numero)}`);
          setCode("");
        },
        onError: (error) => toast.error(messageErreurApi(error, "Le code n'a pas pu être envoyé. Réessayez.")),
      },
    );

  const validerCode = () =>
    confirmer.mutate(code, {
      onSuccess: () => {
        toast.success("Numéro de réception enregistré");
        onTermine?.();
      },
      onError: (error) => toast.error(messageErreurApi(error, "Le code n'a pas pu être vérifié. Réessayez.")),
    });

  if (erreurReseaux) {
    return <p className="text-body-m text-texte2">Les réseaux Mobile Money n'ont pas pu être chargés. Réessayez plus tard.</p>;
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)_auto] sm:items-end">
        <FormField label="Réseau">
          <NativeSelect value={reseau} onChange={(e) => setReseau(e.target.value)} disabled={chargementReseaux}>
            <option value="">Choisir</option>
            {reseaux.map((r) => (
              <option key={r.code} value={r.code}>{r.name}</option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField label="Numéro Mobile Money">
          <Input inputMode="tel" autoComplete="tel-national" placeholder="77 123 45 67" value={numero} onChange={(e) => setNumero(e.target.value)} />
        </FormField>
        <Button onClick={envoyerCode} disabled={!reseau || numero.replace(/\D/g, "").length < 9 || demander.isPending}>
          {demander.isPending && <Loader2 aria-hidden className="animate-spin" />}
          Recevoir un code
        </Button>
      </div>

      {enAttente && (
        <div className="grid gap-3 rounded-control bg-surface p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <FormField label={`Code reçu par SMS au ${numeroLisible(enAttente.numero)} (${enAttente.reseauNom})`} help="Valable 10 minutes.">
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
          </FormField>
          <Button onClick={validerCode} disabled={code.length !== 6 || confirmer.isPending}>
            {confirmer.isPending && <Loader2 aria-hidden className="animate-spin" />}
            Valider
          </Button>
        </div>
      )}
    </div>
  );
}

function NumeroReception() {
  const { data, isLoading, isError } = useMonCompteVersement();
  const [modification, setModification] = useState(false);

  return (
    <section aria-labelledby="titre-numero" className="rounded-card bg-white p-5 lg:p-6">
      <h2 id="titre-numero" className="font-display text-h3 font-bold text-encre">Numéro de réception des loyers</h2>
      <p className="mt-1 text-body-m text-texte2">
        Quand un locataire paie son loyer en ligne, Seek vous envoie le montant complet sur ce numéro. Les frais d'envoi sont payés par Seek.
      </p>
      <div className="mt-4">
        {isLoading ? (
          <div className="h-16 animate-pulse rounded-control bg-surface" aria-label="Chargement du numéro" />
        ) : isError || !data ? (
          <p className="text-body-m text-texte2">Le numéro n'a pas pu être chargé.</p>
        ) : data.compte && !modification ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="inline-flex items-center gap-3 text-body-l text-encre">
              <Smartphone aria-hidden className="size-5 text-baobab" />
              <span>
                <strong>{data.compte.reseauNom}</strong> {numeroLisible(data.compte.numero)}
                <span className="block text-caption text-texte2">Vérifié le {formatDateLongue(data.compte.verifieLe)}</span>
              </span>
            </p>
            <Button variant="outline" onClick={() => setModification(true)}>Changer de numéro</Button>
          </div>
        ) : (
          <>
            {!data.compte && (
              <p className="mb-4 rounded-control bg-soleil-100 p-3 text-body-m text-encre">
                Ajoutez votre numéro pour recevoir les loyers payés en ligne. En attendant, ils restent en attente chez Seek.
              </p>
            )}
            <FormulaireNumero onTermine={() => setModification(false)} />
            {modification && (
              <Button variant="ghost" className="mt-3" onClick={() => setModification(false)}>Garder le numéro actuel</Button>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function Historique() {
  const [page, setPage] = useState(1);
  const { data, isLoading, isError } = useMesVersements(page);

  return (
    <section aria-labelledby="titre-historique" className="rounded-card bg-white p-5 lg:p-6">
      <h2 id="titre-historique" className="font-display text-h3 font-bold text-encre">Historique des versements</h2>
      {isLoading ? (
        <div className="mt-4 h-32 animate-pulse rounded-control bg-surface" aria-label="Chargement des versements" />
      ) : isError || !data ? (
        <p className="mt-4 text-body-m text-texte2">Les versements n'ont pas pu être chargés.</p>
      ) : data.versements.length === 0 ? (
        <p className="mt-4 text-body-m text-texte2">Aucun versement pour le moment. Ils apparaissent ici dès qu'un locataire paie en ligne.</p>
      ) : (
        <>
          <ul className="mt-4 divide-y divide-filet">
            {data.versements.map((v) => (
              <li key={v.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-body-l font-semibold tabular-nums text-encre">{formatFcfa(v.montantRecu ?? v.montant)}</p>
                  <p className="text-caption text-texte2">
                    {v.verseLe
                      ? `Versé le ${formatDateLongue(v.verseLe)}${v.numero ? ` au ${numeroLisible(v.numero)}` : ""}`
                      : `Loyer encaissé le ${formatDateLongue(v.createdAt)}`}
                    {` (${v.echeanceIds.length} échéance${v.echeanceIds.length > 1 ? "s" : ""})`}
                  </p>
                </div>
                <StatusBadge tone={STATUT_VERSEMENT[v.statut].tone}>{STATUT_VERSEMENT[v.statut].label}</StatusBadge>
              </li>
            ))}
          </ul>
          {data.pagination.totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between gap-3">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Précédents</Button>
              <span className="text-caption text-texte2">Page {page} sur {data.pagination.totalPages}</span>
              <Button variant="outline" size="sm" disabled={page >= data.pagination.totalPages} onClick={() => setPage((p) => p + 1)}>Suivants</Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export default function Versements() {
  return (
    <div className="space-y-6 lg:space-y-8">
      <header>
        <h1 className="font-display text-h2 font-bold text-encre lg:text-h1">Mes versements</h1>
        <p className="mt-1 text-body-l text-texte2">Les loyers payés en ligne par vos locataires, envoyés sur votre Mobile Money.</p>
      </header>
      <NumeroReception />
      <Historique />
    </div>
  );
}
