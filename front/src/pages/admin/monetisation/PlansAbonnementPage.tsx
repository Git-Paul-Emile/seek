import { useState } from "react";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { PlanAbonnementAdmin, PlanAbonnementSaisie } from "@/api/abonnement";
import { useAdminCreerPlan, useAdminModifierPlan, useAdminPlans, useAdminSupprimerPlan } from "@/hooks/useAbonnement";
import { EnTeteAdmin, LigneChargement, LigneMessage, Tableau, Td, TeteTableau, Th, Tr } from "@/components/admin/table/Tableau";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/input";
import { SheetDialog } from "@/components/ui/SheetDialog";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Switch } from "@/components/ui/Switch";
import { Textarea } from "@/components/ui/textarea";
import { formatFcfa, formatSaisieMontant, parseMontant } from "@/lib/fcfa";
import { messageErreurApi } from "@/lib/erreurApi";

// Plans d'abonnement (Finances · Monétisation) : prix, durée et quota d'annonces actives, modifiables à tout moment.
// Un abonnement déjà payé garde les conditions de son achat.

/** Le paiement en ligne refuse les montants de moins de 200 FCFA. */
const PRIX_MINIMUM = 200;

function FormulairePlan({ initial, onClose }: { initial?: PlanAbonnementAdmin; onClose: () => void }) {
  const creer = useAdminCreerPlan();
  const modifier = useAdminModifierPlan();
  const [nom, setNom] = useState(initial?.nom ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [prix, setPrix] = useState(initial ? String(initial.prix) : "");
  const [duree, setDuree] = useState(initial ? String(initial.dureeJours) : "30");
  const [quota, setQuota] = useState(initial ? String(initial.quotaAnnonces) : "");
  const [actif, setActif] = useState(initial?.actif ?? true);
  const enCours = creer.isPending || modifier.isPending;

  const erreur =
    nom.trim().length < 2
      ? "Nommez le plan."
      : Number(prix) < PRIX_MINIMUM
        ? `Prix de ${PRIX_MINIMUM} FCFA au moins.`
        : !(Number(duree) >= 1)
          ? "Durée d'un jour au moins."
          : !(Number(quota) >= 1)
            ? "Quota d'une annonce au moins."
            : null;

  const enregistrer = () => {
    if (erreur) return;
    const saisie: PlanAbonnementSaisie = {
      nom: nom.trim(),
      description: description.trim() || null,
      prix: Number(prix),
      dureeJours: Number(duree),
      quotaAnnonces: Number(quota),
      actif,
    };
    const options = {
      onSuccess: () => {
        toast.success(initial ? "Plan mis à jour" : "Plan créé");
        onClose();
      },
      onError: (error: unknown) => toast.error(messageErreurApi(error, "Le plan n'a pas pu être enregistré. Réessayez.")),
    };
    if (initial) modifier.mutate({ id: initial.id, saisie }, options);
    else creer.mutate(saisie, options);
  };

  return (
    <SheetDialog open onOpenChange={(ouvert) => !ouvert && onClose()} title={initial ? `Modifier « ${initial.nom} »` : "Nouveau plan"}>
      <div className="space-y-4">
        <FormField label="Nom">
          <Input value={nom} maxLength={60} onChange={(e) => setNom(e.target.value)} />
        </FormField>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Prix (FCFA)">
            <Input inputMode="numeric" value={formatSaisieMontant(prix)} onChange={(e) => setPrix(String(parseMontant(e.target.value) ?? ""))} />
          </FormField>
          <FormField label="Durée (jours)">
            <Input inputMode="numeric" value={duree} onChange={(e) => setDuree(e.target.value.replace(/\D/g, "").slice(0, 4))} />
          </FormField>
        </div>
        <FormField label="Annonces actives permises">
          <Input inputMode="numeric" value={quota} onChange={(e) => setQuota(e.target.value.replace(/\D/g, "").slice(0, 5))} />
        </FormField>
        <FormField label="Description" hint="(facultatif)">
          <Textarea value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} />
        </FormField>
        <Switch label="Proposé aux propriétaires" checked={actif} onChange={setActif} />
        {initial && initial._count.abonnements > 0 && (
          <p className="text-caption text-texte2">Les {initial._count.abonnements} abonnements déjà payés gardent les conditions de leur achat.</p>
        )}
        {erreur && <p className="text-body-m text-encre" role="status">{erreur}</p>}
      </div>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Button variant="outline" onClick={onClose}>Annuler</Button>
        <Button onClick={enregistrer} disabled={Boolean(erreur) || enCours}>
          {enCours && <Loader2 aria-hidden className="animate-spin" />}
          Enregistrer
        </Button>
      </div>
    </SheetDialog>
  );
}

export default function PlansAbonnementPage() {
  const { data: plans = [], isLoading } = useAdminPlans();
  const supprimer = useAdminSupprimerPlan();
  const [formulaire, setFormulaire] = useState<{ initial?: PlanAbonnementAdmin } | null>(null);
  const [aSupprimer, setASupprimer] = useState<PlanAbonnementAdmin | null>(null);

  return (
    <div>
      <EnTeteAdmin
        titre="Plans d'abonnement"
        description="Chaque plan relève le nombre d'annonces actives d'un propriétaire pendant sa durée."
        retour={{ to: "/admin/monetisation/config", label: "Monétisation" }}
        actions={
          <Button onClick={() => setFormulaire({})}>
            <Plus aria-hidden />
            Nouveau plan
          </Button>
        }
      />
      <Tableau label="Plans d'abonnement">
        <TeteTableau>
          <Th>Plan</Th>
          <Th alignement="droite">Prix</Th>
          <Th alignement="droite">Durée</Th>
          <Th alignement="droite">Annonces</Th>
          <Th alignement="droite">Vendus</Th>
          <Th>Statut</Th>
          <Th alignement="droite">Actions</Th>
        </TeteTableau>
        <tbody>
          {isLoading ? (
            <LigneChargement colonnes={7} label="Chargement des plans" />
          ) : plans.length === 0 ? (
            <LigneMessage colonnes={7}>Aucun plan. Créez-en un pour proposer des abonnements.</LigneMessage>
          ) : (
            plans.map((plan) => (
              <Tr key={plan.id}>
                <Td>
                  <span className="font-semibold">{plan.nom}</span>
                  {plan.description && <span className="block text-caption text-texte2">{plan.description}</span>}
                </Td>
                <Td montant>{formatFcfa(plan.prix)}</Td>
                <Td alignement="droite">{plan.dureeJours} j</Td>
                <Td alignement="droite">{plan.quotaAnnonces}</Td>
                <Td alignement="droite">{plan._count.abonnements}</Td>
                <Td>{plan.actif ? <StatusBadge tone="positif">Proposé</StatusBadge> : <StatusBadge tone="neutre">Masqué</StatusBadge>}</Td>
                <Td alignement="droite">
                  <div className="flex justify-end gap-2">
                    <Button size="icon-sm" variant="outline" aria-label={`Modifier ${plan.nom}`} onClick={() => setFormulaire({ initial: plan })}>
                      <Pencil aria-hidden />
                    </Button>
                    <Button size="icon-sm" variant="outline" aria-label={`Supprimer ${plan.nom}`} onClick={() => setASupprimer(plan)}>
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                </Td>
              </Tr>
            ))
          )}
        </tbody>
      </Tableau>

      {formulaire && <FormulairePlan initial={formulaire.initial} onClose={() => setFormulaire(null)} />}
      {aSupprimer && (
        <ConfirmModal
          title={`Supprimer « ${aSupprimer.nom} » ?`}
          message={
            aSupprimer._count.abonnements > 0
              ? "Ce plan a déjà été vendu : il sera masqué pour les propriétaires, et l'historique est conservé."
              : "Ce plan n'a jamais été vendu : il sera supprimé."
          }
          confirmLabel={aSupprimer._count.abonnements > 0 ? "Masquer" : "Supprimer"}
          variant={aSupprimer._count.abonnements > 0 ? "warning" : "danger"}
          isPending={supprimer.isPending}
          onCancel={() => setASupprimer(null)}
          onConfirm={() =>
            supprimer.mutate(aSupprimer.id, {
              onSuccess: (resultat) => {
                toast.success(resultat.supprime ? "Plan supprimé" : "Plan masqué");
                setASupprimer(null);
              },
              onError: (error) => toast.error(messageErreurApi(error, "Le plan n'a pas pu être supprimé.")),
            })
          }
        />
      )}
    </div>
  );
}
