import { useState } from "react";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { CategorieCharge } from "@/api/charge";
import {
  useCategoriesCharges,
  useCreerCategorieCharge,
  useModifierCategorieCharge,
  useSupprimerCategorieCharge,
} from "@/hooks/useCharges";
import { EnTeteAdmin, LigneChargement, LigneMessage, Tableau, Td, TeteTableau, Th, Tr } from "@/components/admin/table/Tableau";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/input";
import { SheetDialog } from "@/components/ui/SheetDialog";
import { messageErreurApi } from "@/lib/erreurApi";

// Catégories de charges (hébergement, stockage, communication...), gérées par l'admin.
// Une catégorie qui classe encore des charges ne se supprime pas.

function FormulaireCategorie({ initial, onClose }: { initial?: CategorieCharge; onClose: () => void }) {
  const creer = useCreerCategorieCharge();
  const modifier = useModifierCategorieCharge();
  const [nom, setNom] = useState(initial?.nom ?? "");
  const [ordre, setOrdre] = useState(initial ? String(initial.ordre) : "0");
  const enCours = creer.isPending || modifier.isPending;
  const erreur = nom.trim().length < 2 ? "Nommez la catégorie (2 caractères au moins)." : null;

  const enregistrer = () => {
    if (erreur) return;
    const saisie = { nom: nom.trim(), ordre: Number(ordre) || 0 };
    const options = {
      onSuccess: () => {
        toast.success(initial ? "Catégorie modifiée" : "Catégorie créée");
        onClose();
      },
      onError: (error: unknown) => toast.error(messageErreurApi(error, "La catégorie n'a pas pu être enregistrée.")),
    };
    if (initial) modifier.mutate({ id: initial.id, saisie }, options);
    else creer.mutate(saisie, options);
  };

  return (
    <SheetDialog open onOpenChange={(ouvert) => !ouvert && onClose()} title={initial ? `Modifier « ${initial.nom} »` : "Nouvelle catégorie"}>
      <div className="space-y-4">
        <FormField label="Nom">
          <Input value={nom} maxLength={60} placeholder="Hébergement" onChange={(e) => setNom(e.target.value)} />
        </FormField>
        <FormField label="Ordre d'affichage" help="Les catégories s'affichent de la plus petite valeur à la plus grande.">
          <Input inputMode="numeric" value={ordre} onChange={(e) => setOrdre(e.target.value.replace(/\D/g, "").slice(0, 4))} />
        </FormField>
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

export default function CategoriesChargesPage() {
  const { data: categories = [], isLoading, isError } = useCategoriesCharges();
  const supprimer = useSupprimerCategorieCharge();
  const [formulaire, setFormulaire] = useState<{ initial?: CategorieCharge } | null>(null);
  const [aSupprimer, setASupprimer] = useState<CategorieCharge | null>(null);

  return (
    <div>
      <EnTeteAdmin
        titre="Catégories de charges"
        description="Elles classent les charges et servent à la répartition des dépenses."
        retour={{ to: "/admin/charges", label: "Charges" }}
        actions={
          <Button onClick={() => setFormulaire({})}>
            <Plus aria-hidden />
            Nouvelle catégorie
          </Button>
        }
      />
      <Tableau label="Catégories de charges">
        <TeteTableau>
          <Th>Catégorie</Th>
          <Th alignement="droite">Charges</Th>
          <Th alignement="droite">Ordre</Th>
          <Th alignement="droite">Actions</Th>
        </TeteTableau>
        <tbody>
          {isLoading ? (
            <LigneChargement colonnes={4} label="Chargement des catégories" />
          ) : isError ? (
            <LigneMessage colonnes={4}>Les catégories n'ont pas pu être chargées.</LigneMessage>
          ) : categories.length === 0 ? (
            <LigneMessage colonnes={4}>Aucune catégorie. Créez-en une avant d'ajouter des charges.</LigneMessage>
          ) : (
            categories.map((categorie) => (
              <Tr key={categorie.id}>
                <Td><span className="font-semibold">{categorie.nom}</span></Td>
                <Td alignement="droite">{categorie._count.charges}</Td>
                <Td alignement="droite">{categorie.ordre}</Td>
                <Td alignement="droite">
                  <div className="flex justify-end gap-2">
                    <Button size="icon-sm" variant="outline" aria-label={`Modifier ${categorie.nom}`} onClick={() => setFormulaire({ initial: categorie })}>
                      <Pencil aria-hidden />
                    </Button>
                    <Button size="icon-sm" variant="outline" aria-label={`Supprimer ${categorie.nom}`} onClick={() => setASupprimer(categorie)}>
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                </Td>
              </Tr>
            ))
          )}
        </tbody>
      </Tableau>

      {formulaire && <FormulaireCategorie initial={formulaire.initial} onClose={() => setFormulaire(null)} />}
      {aSupprimer && (
        <ConfirmModal
          title={`Supprimer « ${aSupprimer.nom} » ?`}
          message={
            aSupprimer._count.charges > 0
              ? `Cette catégorie classe ${aSupprimer._count.charges} charge(s) : changez-les de catégorie avant de la supprimer.`
              : "Cette catégorie ne classe aucune charge : elle sera supprimée."
          }
          confirmLabel="Supprimer"
          variant="danger"
          isPending={supprimer.isPending}
          onCancel={() => setASupprimer(null)}
          onConfirm={() =>
            supprimer.mutate(aSupprimer.id, {
              onSuccess: () => {
                toast.success("Catégorie supprimée");
                setASupprimer(null);
              },
              onError: (error) => toast.error(messageErreurApi(error, "La catégorie n'a pas pu être supprimée.")),
            })
          }
        />
      )}
    </div>
  );
}
