import { useState } from "react";
import { Link } from "react-router-dom";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import type { StatutVersement } from "@/api/versement";
import { useRelancerVersement, useResumeVersementsAdmin, useVersementsAdmin } from "@/hooks/useVersements";
import { EnTeteAdmin, FiltresStatut, LigneChargement, LigneMessage, Tableau, Td, TeteTableau, Th, Tr } from "@/components/admin/table/Tableau";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatDateLongue } from "@/lib/dates";
import { formatFcfa } from "@/lib/fcfa";
import { messageErreurApi } from "@/lib/erreurApi";
import { STATUT_VERSEMENT, numeroLisible } from "@/lib/versements";

// Versements des loyers (Finances) : chaque loyer payé en ligne est envoyé au propriétaire, frais payés par Seek.
// Un versement refusé peut être relancé ; il part alors vers le numéro actuel du propriétaire.

type Filtre = "TOUS" | StatutVersement;

const RESULTAT_RELANCE: Record<string, string> = {
  ENVOYE: "Versement envoyé",
  SUSPENDU: "Relancé : il partira à la réactivation des versements automatiques",
  NON_CONFIGURE: "Relancé : le prestataire de paiement n'est pas configuré",
  SANS_COMPTE: "Relancé : le propriétaire n'a pas encore de numéro de réception",
  REPORTE: "L'envoi a échoué, il sera retenté automatiquement",
  DEJA_PRIS: "Ce versement est déjà en cours d'envoi",
};

function Indicateur({ titre, valeur, detail }: { titre: string; valeur: string; detail?: string }) {
  return (
    <div className="rounded-card border border-filet bg-white p-4">
      <p className="text-body-m text-texte2">{titre}</p>
      <p className="mt-1 font-display text-h3 font-bold tabular-nums text-encre">{valeur}</p>
      {detail && <p className="text-caption text-texte2">{detail}</p>}
    </div>
  );
}

export default function VersementsAdminPage() {
  const [filtre, setFiltre] = useState<Filtre>("TOUS");
  const [page, setPage] = useState(1);
  const { data: resume } = useResumeVersementsAdmin();
  const { data, isLoading, isError } = useVersementsAdmin(filtre === "TOUS" ? undefined : filtre, page);
  const relancer = useRelancerVersement();

  return (
    <div>
      <EnTeteAdmin
        titre="Versements des loyers"
        description="Les loyers payés en ligne, envoyés aux propriétaires sur leur Mobile Money. Les frais d'envoi sont payés par Seek."
      />

      {resume && !resume.versementsAutomatiques && (
        <p className="mb-4 rounded-card bg-soleil-100 p-4 text-body-m text-encre">
          Les versements automatiques sont coupés : les loyers encaissés restent « à verser ».{" "}
          <Link to="/admin/monetisation/config" className="font-semibold text-baobab hover:underline">Les activer dans Monétisation</Link>
        </p>
      )}
      {resume && resume.versementsAutomatiques && !resume.prestataireConfigure && (
        <p className="mb-4 rounded-card bg-soleil-100 p-4 text-body-m text-encre">
          Le prestataire de paiement n'est pas configuré sur le serveur : aucun versement ne peut partir.
        </p>
      )}

      {resume && (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Indicateur titre="À verser" valeur={formatFcfa(resume.aVerser.montant)} detail={`${resume.aVerser.nombre} versement(s)`} />
          <Indicateur titre="Refusés" valeur={String(resume.echecs.nombre)} detail={resume.echecs.nombre ? formatFcfa(resume.echecs.montant) : "Aucun"} />
          <Indicateur titre="Versé ce mois-ci" valeur={formatFcfa(resume.verseCeMois.montant)} detail={`${resume.verseCeMois.nombre} versement(s)`} />
          <Indicateur
            titre="Frais payés ce mois-ci"
            valeur={formatFcfa(resume.frais.moisEnCours)}
            detail={`Estimation : ${formatFcfa(resume.frais.estimationMensuelle)} par mois`}
          />
        </div>
      )}

      <div className="mb-4">
        <FiltresStatut<Filtre>
          label="Statut"
          valeur={filtre}
          onChange={(valeur) => {
            setFiltre(valeur);
            setPage(1);
          }}
          options={[
            { valeur: "TOUS", label: "Tous les versements" },
            { valeur: "A_VERSER", label: "À verser", compteur: resume?.aVerser.nombre },
            { valeur: "EN_COURS", label: "En cours", compteur: resume?.enCours.nombre },
            { valeur: "ECHEC", label: "Refusés", compteur: resume?.echecs.nombre },
            { valeur: "VERSE", label: "Versés" },
          ]}
        />
      </div>

      <Tableau label="Versements des loyers">
        <TeteTableau>
          <Th>Propriétaire</Th>
          <Th alignement="droite">Montant dû</Th>
          <Th>Destinataire</Th>
          <Th>Date</Th>
          <Th alignement="droite">Frais Seek</Th>
          <Th>Statut</Th>
          <Th alignement="droite">Actions</Th>
        </TeteTableau>
        <tbody>
          {isLoading ? (
            <LigneChargement colonnes={7} label="Chargement des versements" />
          ) : isError || !data ? (
            <LigneMessage colonnes={7}>Les versements n'ont pas pu être chargés.</LigneMessage>
          ) : data.versements.length === 0 ? (
            <LigneMessage colonnes={7}>Aucun versement.</LigneMessage>
          ) : (
            data.versements.map((v) => (
              <Tr key={v.id}>
                <Td>
                  <span className="font-semibold">{v.proprietaire.prenom} {v.proprietaire.nom}</span>
                  <span className="block text-caption text-texte2">{v.proprietaire.telephone}</span>
                </Td>
                <Td montant>{formatFcfa(v.montant)}</Td>
                <Td>{v.numero ? numeroLisible(v.numero) : <span className="text-texte2">Non défini</span>}</Td>
                <Td>
                  {v.verseLe ? `Versé le ${formatDateLongue(v.verseLe)}` : `Encaissé le ${formatDateLongue(v.createdAt)}`}
                  {v.derniereErreur && v.statut !== "VERSE" && <span className="block text-caption text-texte2">{v.derniereErreur}</span>}
                </Td>
                <Td alignement="droite" className="tabular-nums">{v.fraisSeek !== null ? formatFcfa(v.fraisSeek) : "—"}</Td>
                <Td>
                  <StatusBadge tone={STATUT_VERSEMENT[v.statut].tone}>{STATUT_VERSEMENT[v.statut].label}</StatusBadge>
                  {v.tentatives > 1 && v.statut === "A_VERSER" && <span className="block text-caption text-texte2">{v.tentatives} essais</span>}
                </Td>
                <Td alignement="droite">
                  {(v.statut === "ECHEC" || v.statut === "A_VERSER") && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={relancer.isPending}
                      onClick={() =>
                        relancer.mutate(v.id, {
                          onSuccess: ({ resultat }) => toast.success(RESULTAT_RELANCE[resultat] ?? "Versement relancé"),
                          onError: (error) => toast.error(messageErreurApi(error, "Le versement n'a pas pu être relancé.")),
                        })
                      }
                    >
                      <RotateCcw aria-hidden />
                      Relancer
                    </Button>
                  )}
                </Td>
              </Tr>
            ))
          )}
        </tbody>
      </Tableau>
      {data && data.pagination.totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between gap-3">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Précédents</Button>
          <span className="text-caption text-texte2">Page {page} sur {data.pagination.totalPages}</span>
          <Button variant="outline" size="sm" disabled={page >= data.pagination.totalPages} onClick={() => setPage((p) => p + 1)}>Suivants</Button>
        </div>
      )}
    </div>
  );
}
