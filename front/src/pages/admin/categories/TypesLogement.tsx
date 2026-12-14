import { useState } from "react";
import { Link } from "react-router-dom";
import { ListChecks, Loader2, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import type { TypeLogement } from "@/api/typeLogement";
import { useCreateTypeLogement, useDeleteTypeLogement, useTypeLogementsAdmin, useUpdateTypeLogement } from "@/hooks/useTypeLogements";
import { Button, buttonVariants } from "@/components/ui/button";
import { Chip } from "@/components/ui/Chip";
import { SheetDialog } from "@/components/ui/SheetDialog";
import { PageReferentiel } from "@/components/admin/referentiel/PageReferentiel";
import { messageErreurApi } from "@/lib/erreurApi";
import { CHOIX_USAGE, USAGES_BIEN, type UsageBien } from "@/lib/usage";

// Types de logement (Configuration · Catégories) : liste de référence au modèle commun, avec
// une image par type, les usages ouverts à chaque type et un accès aux champs du formulaire.

function FenetreUsages({ type, onClose }: { type: TypeLogement; onClose: () => void }) {
  const update = useUpdateTypeLogement();
  const [usages, setUsages] = useState<UsageBien[]>(type.usages);

  const basculer = (usage: UsageBien) =>
    setUsages((actuels) => (actuels.includes(usage) ? actuels.filter((u) => u !== usage) : [...actuels, usage]));

  const enregistrer = () =>
    update.mutate(
      // Ordre stable, quel que soit l'ordre des clics.
      { id: type.id, payload: { usages: USAGES_BIEN.filter((u) => usages.includes(u)) } },
      {
        onSuccess: () => {
          toast.success("Usages enregistrés");
          onClose();
        },
        onError: (error) => toast.error(messageErreurApi(error, "Les usages n'ont pas pu être enregistrés. Réessayez.")),
      },
    );

  return (
    <SheetDialog
      open
      onOpenChange={(ouvert) => !ouvert && onClose()}
      title={`Usages pour « ${type.nom} »`}
      description="Les propriétaires ne pourront choisir ce type que pour les usages cochés. Les annonces déjà publiées ne changent pas."
    >
      <div role="group" aria-label="Usages ouverts" className="flex flex-wrap gap-2">
        {USAGES_BIEN.map((usage) => (
          <Chip key={usage} selected={usages.includes(usage)} onClick={() => basculer(usage)}>
            {CHOIX_USAGE[usage].titre}
          </Chip>
        ))}
      </div>
      {usages.length === 0 && <p className="mt-3 text-body-m text-encre">Cochez au moins un usage.</p>}
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Annuler
        </Button>
        <Button type="button" onClick={enregistrer} disabled={usages.length === 0 || update.isPending}>
          {update.isPending && <Loader2 aria-hidden className="animate-spin" />}
          Enregistrer
        </Button>
      </div>
    </SheetDialog>
  );
}

export default function TypesLogement() {
  const { data: types = [], isLoading } = useTypeLogementsAdmin();
  const create = useCreateTypeLogement();
  const update = useUpdateTypeLogement();
  const remove = useDeleteTypeLogement();
  const [typeUsages, setTypeUsages] = useState<TypeLogement | null>(null);

  return (
    <>
      <PageReferentiel
        textes={{
          titre: "Types de logement",
          description: "Appartement, villa, salle des fêtes… Chaque type a ses usages (location, événementiel, vente) et ses propres champs dans le formulaire d'annonce.",
          unElement: "un type",
          ceElement: "ce type",
          exempleNom: "Appartement",
        }}
        elements={types}
        isLoading={isLoading}
        avecImage
        creer={(saisie) => create.mutateAsync(saisie)}
        modifier={(id, payload) => update.mutateAsync({ id, payload })}
        supprimer={(id) => remove.mutateAsync(id)}
        actionLigne={(type) => (
          <>
            <button
              type="button"
              onClick={() => setTypeUsages(type)}
              aria-label={`Usages ouverts pour ${type.nom}`}
              title="Usages ouverts"
              className={buttonVariants({ size: "icon-sm", variant: "outline" })}
            >
              <ListChecks aria-hidden />
            </button>
            <Link
              to={`/admin/biens/types/${type.id}/champs`}
              aria-label={`Champs du formulaire pour ${type.nom}`}
              title="Champs du formulaire"
              className={buttonVariants({ size: "icon-sm", variant: "outline" })}
            >
              <SlidersHorizontal aria-hidden />
            </Link>
          </>
        )}
      />
      {typeUsages && <FenetreUsages type={typeUsages} onClose={() => setTypeUsages(null)} />}
    </>
  );
}
