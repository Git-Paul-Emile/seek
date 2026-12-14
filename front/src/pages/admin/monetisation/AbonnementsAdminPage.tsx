import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useAdminAbonnements } from "@/hooks/useAbonnement";
import { EnTeteAdmin, LigneChargement, LigneMessage, Tableau, Td, TeteTableau, Th, Tr } from "@/components/admin/table/Tableau";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/Chip";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatDateLongue } from "@/lib/dates";
import { formatFcfa } from "@/lib/fcfa";

// Abonnements payés par les propriétaires (Finances · Monétisation).

const PAR_PAGE = 20;

export default function AbonnementsAdminPage() {
  const [page, setPage] = useState(1);
  const [enCours, setEnCours] = useState(false);
  const { data, isLoading } = useAdminAbonnements({ page, limit: PAR_PAGE, enCours });
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAR_PAGE));
  const maintenant = new Date();

  return (
    <div>
      <EnTeteAdmin titre="Abonnements" description={`${total} abonnement${total > 1 ? "s" : ""}`} retour={{ to: "/admin/monetisation/config", label: "Monétisation" }} />
      <div className="mb-4 flex gap-2">
        <Chip selected={!enCours} onClick={() => { setEnCours(false); setPage(1); }}>Tous</Chip>
        <Chip selected={enCours} onClick={() => { setEnCours(true); setPage(1); }}>En cours</Chip>
      </div>
      <Tableau label="Abonnements des propriétaires">
        <TeteTableau>
          <Th>Propriétaire</Th>
          <Th>Plan</Th>
          <Th>Période</Th>
          <Th alignement="droite">Prix</Th>
          <Th>Statut</Th>
        </TeteTableau>
        <tbody>
          {isLoading ? (
            <LigneChargement colonnes={5} label="Chargement des abonnements" />
          ) : items.length === 0 ? (
            <LigneMessage colonnes={5}>Aucun abonnement.</LigneMessage>
          ) : (
            items.map((abonnement) => {
              const actif = new Date(abonnement.dateDebut) <= maintenant && new Date(abonnement.dateFin) > maintenant;
              const aVenir = new Date(abonnement.dateDebut) > maintenant;
              return (
                <Tr key={abonnement.id}>
                  <Td>
                    <span className="font-semibold">{abonnement.proprietaire.prenom} {abonnement.proprietaire.nom}</span>
                    <span className="block text-caption text-texte2">{abonnement.proprietaire.telephone}</span>
                  </Td>
                  <Td>
                    {abonnement.planNom}
                    <span className="block text-caption text-texte2">{abonnement.quotaAnnonces} annonces</span>
                  </Td>
                  <Td>{formatDateLongue(abonnement.dateDebut)} au {formatDateLongue(abonnement.dateFin)}</Td>
                  <Td montant>{formatFcfa(abonnement.prix)}</Td>
                  <Td>
                    {actif ? <StatusBadge tone="positif">En cours</StatusBadge> : aVenir ? <StatusBadge tone="attente">À venir</StatusBadge> : <StatusBadge tone="neutre">Terminé</StatusBadge>}
                  </Td>
                </Tr>
              );
            })
          )}
        </tbody>
      </Tableau>
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-2">
          <Button size="icon-sm" variant="outline" aria-label="Page précédente" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            <ChevronLeft aria-hidden />
          </Button>
          <span className="text-body-m text-encre">Page {page} sur {pages}</span>
          <Button size="icon-sm" variant="outline" aria-label="Page suivante" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            <ChevronRight aria-hidden />
          </Button>
        </div>
      )}
    </div>
  );
}
