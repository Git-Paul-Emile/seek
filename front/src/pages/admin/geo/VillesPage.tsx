import { useState, type FormEvent } from "react";
import { Globe2, Loader2, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAllPaysAdmin, useAllRegionsAdmin, useAllVillesAdmin, useCreateVille, useUpdateVille, useDeleteVille } from "@/hooks/useGeo";
import type { Pays, Ville } from "@/api/geo";
import { Button } from "@/components/ui/button";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/NativeSelect";
import { SearchField } from "@/components/home/HomeSearchForm";
import { SheetDialog } from "@/components/ui/SheetDialog";
import { EnTeteAdmin, LigneChargement, LigneMessage, Tableau, Td, TeteTableau, Th, Tr } from "@/components/admin/table/Tableau";
import { messageErreurApi } from "@/lib/erreurApi";

// Villes de la plateforme (Configuration · Géographie) : même modèle que la page Pays,
// avec un filtre par pays au-dessus du tableau.

const NB_COLONNES = 5;

function FormulaireVille({ initial, paysList, onClose }: { initial?: Ville; paysList: Pays[]; onClose: () => void }) {
  const create = useCreateVille();
  const update = useUpdateVille();
  const [nom, setNom] = useState(initial?.nom ?? "");
  const [paysId, setPaysId] = useState(initial?.paysId ?? "");
  const [regionId, setRegionId] = useState(initial?.regionId ?? "");
  const { data: regions = [] } = useAllRegionsAdmin(paysId || undefined);
  const [erreurs, setErreurs] = useState<{ nom?: string; paysId?: string; regionId?: string }>({});
  const enCours = create.isPending || update.isPending;

  const enregistrer = async (event: FormEvent) => {
    event.preventDefault();
    const nouvelles = {
      paysId: paysId ? undefined : "Choisissez le pays de la ville.",
      regionId: regionId ? undefined : "Choisissez la région de la ville.",
      nom: nom.trim() ? undefined : "Indiquez le nom de la ville, par exemple Dakar.",
    };
    setErreurs(nouvelles);
    if (nouvelles.nom || nouvelles.paysId || nouvelles.regionId) return;
    const data = { nom: nom.trim(), paysId, regionId };
    try {
      if (initial) await update.mutateAsync({ id: initial.id, data });
      else await create.mutateAsync(data);
      toast.success(initial ? "Ville modifiée" : "Ville ajoutée");
      onClose();
    } catch (error) {
      toast.error(messageErreurApi(error, "La ville n'a pas pu être enregistrée. Réessayez."));
    }
  };

  return (
    <SheetDialog open onOpenChange={(open) => !open && onClose()} title={initial ? "Modifier la ville / commune" : "Ajouter une ville / commune"}>
      <form onSubmit={enregistrer} noValidate className="space-y-5">
        <FormField label="Pays" error={erreurs.paysId}>
            <NativeSelect value={paysId} onChange={(event) => { setPaysId(event.target.value); setRegionId(""); }}>
            <option value="">Choisir un pays</option>
            {paysList.map((pays) => (
              <option key={pays.id} value={pays.id}>
                {pays.nom}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField label="Région" error={erreurs.regionId}>
          <NativeSelect value={regionId} onChange={(event) => setRegionId(event.target.value)} disabled={!paysId}>
            <option value="">{paysId ? "Choisir une région" : "Choisissez d'abord le pays"}</option>
            {regions.map((region) => <option key={region.id} value={region.id}>{region.nom}</option>)}
          </NativeSelect>
        </FormField>
        <FormField label="Nom de la ville / commune" error={erreurs.nom}>
          <Input value={nom} onChange={(event) => setNom(event.target.value)} placeholder="Dakar" />
        </FormField>
        <div className="grid gap-3 sm:grid-cols-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" disabled={enCours}>
            {enCours && <Loader2 aria-hidden className="animate-spin" />}
            {initial ? "Enregistrer" : "Ajouter"}
          </Button>
        </div>
      </form>
    </SheetDialog>
  );
}

export default function VillesPage() {
  const { data: paysList = [] } = useAllPaysAdmin();
  const [filtrePays, setFiltrePays] = useState("");
  const [filtreRegion, setFiltreRegion] = useState("");
  const { data: regionsFiltre = [] } = useAllRegionsAdmin(filtrePays || undefined);
  const { data: villes = [], isLoading } = useAllVillesAdmin(filtrePays || undefined, filtreRegion || undefined);
  const deleteVille = useDeleteVille();
  const [formulaire, setFormulaire] = useState<{ initial?: Ville } | null>(null);
  const [aSupprimer, setASupprimer] = useState<Ville | null>(null);

  const supprimer = async () => {
    if (!aSupprimer) return;
    try {
      await deleteVille.mutateAsync(aSupprimer.id);
      toast.success("Ville supprimée");
    } catch (error) {
      toast.error(messageErreurApi(error, "La ville n'a pas pu être supprimée."));
    } finally {
      setASupprimer(null);
    }
  };

  return (
    <div>
      <EnTeteAdmin
        titre="Villes"
        description="Les villes de chaque pays, proposées dans les annonces et la recherche."
        actions={
          <Button onClick={() => setFormulaire({})}>
            <Plus aria-hidden />
            Ajouter une ville
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        <div className="w-full rounded-control border border-filet bg-white sm:w-60">
          <SearchField
            label="Pays"
            icon={Globe2}
            value={filtrePays}
            onChange={(value) => { setFiltrePays(value); setFiltreRegion(""); }}
            placeholder="Tous les pays"
            options={paysList.map((pays) => ({ value: pays.id, label: pays.nom }))}
          />
        </div>
        <div className="w-full rounded-control border border-filet bg-white sm:w-60">
          <SearchField
            label="Région"
            icon={MapPin}
            value={filtreRegion}
            onChange={setFiltreRegion}
            placeholder={filtrePays ? "Toutes les régions" : "Choisissez un pays"}
            options={regionsFiltre.map((region) => ({ value: region.id, label: region.nom }))}
            disabled={!filtrePays}
          />
        </div>
      </div>

      <Tableau label="Villes et communes">
        <TeteTableau>
          <Th>Ville / commune</Th>
          <Th>Région</Th>
          <Th>Pays</Th>
          <Th alignement="droite">Quartiers</Th>
          <Th alignement="droite">
            <span className="sr-only">Actions</span>
          </Th>
        </TeteTableau>
        <tbody>
          {isLoading ? (
            <LigneChargement colonnes={NB_COLONNES} label="Chargement des villes" />
          ) : villes.length === 0 ? (
            <LigneMessage colonnes={NB_COLONNES}>Aucune ville pour ce filtre. Ajoutez la première.</LigneMessage>
          ) : (
            villes.map((ville) => {
              const nbQuartiers = ville._count?.quartiers ?? 0;
              return (
                <Tr key={ville.id}>
                  <Td className="font-semibold">{ville.nom}</Td>
                  <Td>{ville.region?.nom ?? "—"}</Td>
                  <Td>
                    {ville.pays && (
                      <>
                        <span className="font-mono text-ref text-texte2">{ville.pays.code}</span> {ville.pays.nom}
                      </>
                    )}
                  </Td>
                  <Td montant>
                    {nbQuartiers} quartier{nbQuartiers > 1 ? "s" : ""}
                  </Td>
                  <Td alignement="droite">
                    <div className="flex justify-end gap-2">
                      <Button size="icon-sm" variant="outline" aria-label={`Modifier ${ville.nom}`} onClick={() => setFormulaire({ initial: ville })}>
                        <Pencil aria-hidden />
                      </Button>
                      <Button size="icon-sm" variant="outline" aria-label={`Supprimer ${ville.nom}`} onClick={() => setASupprimer(ville)}>
                        <Trash2 aria-hidden />
                      </Button>
                    </div>
                  </Td>
                </Tr>
              );
            })
          )}
        </tbody>
      </Tableau>

      {formulaire && <FormulaireVille initial={formulaire.initial} paysList={paysList} onClose={() => setFormulaire(null)} />}
      <ConfirmModal
        open={Boolean(aSupprimer)}
        title="Supprimer cette ville ?"
        message={`« ${aSupprimer?.nom ?? ""} » sera supprimée, ainsi que ses quartiers.`}
        confirmLabel="Supprimer"
        isPending={deleteVille.isPending}
        onConfirm={supprimer}
        onCancel={() => setASupprimer(null)}
      />
    </div>
  );
}
