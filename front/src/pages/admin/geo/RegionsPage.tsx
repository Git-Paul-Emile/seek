import { useState, type FormEvent } from "react";
import { Globe2, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAllPaysAdmin, useAllRegionsAdmin, useCreateRegion, useUpdateRegion, useDeleteRegion } from "@/hooks/useGeo";
import type { Pays, Region } from "@/api/geo";
import { Button } from "@/components/ui/button";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/NativeSelect";
import { SearchField } from "@/components/home/HomeSearchForm";
import { SheetDialog } from "@/components/ui/SheetDialog";
import { EnTeteAdmin, LigneChargement, LigneMessage, Tableau, Td, TeteTableau, Th, Tr } from "@/components/admin/table/Tableau";
import { messageErreurApi } from "@/lib/erreurApi";

const NB_COLONNES = 4;

function FormulaireRegion({ initial, paysList, onClose }: { initial?: Region; paysList: Pays[]; onClose: () => void }) {
  const create = useCreateRegion();
  const update = useUpdateRegion();
  const [nom, setNom] = useState(initial?.nom ?? "");
  const [paysId, setPaysId] = useState(initial?.paysId ?? "");
  const [erreurs, setErreurs] = useState<{ nom?: string; paysId?: string }>({});
  const enCours = create.isPending || update.isPending;

  const enregistrer = async (event: FormEvent) => {
    event.preventDefault();
    const nouvelles = {
      paysId: paysId ? undefined : "Choisissez le pays de la région.",
      nom: nom.trim() ? undefined : "Indiquez le nom de la région.",
    };
    setErreurs(nouvelles);
    if (nouvelles.nom || nouvelles.paysId) return;
    try {
      const data = { nom: nom.trim(), paysId };
      if (initial) await update.mutateAsync({ id: initial.id, data });
      else await create.mutateAsync(data);
      toast.success(initial ? "Région modifiée" : "Région ajoutée");
      onClose();
    } catch (error) {
      toast.error(messageErreurApi(error, "La région n'a pas pu être enregistrée."));
    }
  };

  return (
    <SheetDialog open onOpenChange={(open) => !open && onClose()} title={initial ? "Modifier la région" : "Ajouter une région"}>
      <form onSubmit={enregistrer} noValidate className="space-y-5">
        <FormField label="Pays" error={erreurs.paysId}>
          <NativeSelect value={paysId} onChange={(event) => setPaysId(event.target.value)}>
            <option value="">Choisir un pays</option>
            {paysList.map((pays) => <option key={pays.id} value={pays.id}>{pays.nom}</option>)}
          </NativeSelect>
        </FormField>
        <FormField label="Nom de la région" error={erreurs.nom}>
          <Input value={nom} onChange={(event) => setNom(event.target.value)} placeholder="Dakar" />
        </FormField>
        <div className="grid gap-3 sm:grid-cols-2">
          <Button type="button" variant="outline" onClick={onClose}>Annuler</Button>
          <Button type="submit" disabled={enCours}>
            {enCours && <Loader2 aria-hidden className="animate-spin" />}
            {initial ? "Enregistrer" : "Ajouter"}
          </Button>
        </div>
      </form>
    </SheetDialog>
  );
}

export default function RegionsPage() {
  const { data: paysList = [] } = useAllPaysAdmin();
  const [filtrePays, setFiltrePays] = useState("");
  const { data: regions = [], isLoading } = useAllRegionsAdmin(filtrePays || undefined);
  const deleteRegion = useDeleteRegion();
  const [formulaire, setFormulaire] = useState<{ initial?: Region } | null>(null);
  const [aSupprimer, setASupprimer] = useState<Region | null>(null);

  const supprimer = async () => {
    if (!aSupprimer) return;
    try {
      await deleteRegion.mutateAsync(aSupprimer.id);
      toast.success("Région supprimée");
    } catch (error) {
      toast.error(messageErreurApi(error, "La région n'a pas pu être supprimée."));
    } finally {
      setASupprimer(null);
    }
  };

  return (
    <div>
      <EnTeteAdmin titre="Régions" description="Les régions administratives entre les pays et les villes / communes." actions={
        <Button onClick={() => setFormulaire({})}><Plus aria-hidden />Ajouter une région</Button>
      } />
      <div className="mb-4 w-full rounded-control border border-filet bg-white sm:w-60">
        <SearchField
          label="Pays"
          icon={Globe2}
          value={filtrePays}
          onChange={setFiltrePays}
          placeholder="Tous les pays"
          options={paysList.map((pays) => ({ value: pays.id, label: pays.nom }))}
        />
      </div>
      <Tableau label="Régions">
        <TeteTableau><Th>Région</Th><Th>Pays</Th><Th alignement="droite">Villes / communes</Th><Th alignement="droite"><span className="sr-only">Actions</span></Th></TeteTableau>
        <tbody>
          {isLoading ? <LigneChargement colonnes={NB_COLONNES} label="Chargement des régions" /> : regions.length === 0 ? (
            <LigneMessage colonnes={NB_COLONNES}>Aucune région pour ce filtre.</LigneMessage>
          ) : regions.map((region) => (
            <Tr key={region.id}>
              <Td className="font-semibold">{region.nom}</Td>
              <Td>{region.pays?.nom}</Td>
              <Td montant>{region._count?.villes ?? 0}</Td>
              <Td alignement="droite"><div className="flex justify-end gap-2">
                <Button size="icon-sm" variant="outline" aria-label={`Modifier ${region.nom}`} onClick={() => setFormulaire({ initial: region })}><Pencil aria-hidden /></Button>
                <Button size="icon-sm" variant="outline" aria-label={`Supprimer ${region.nom}`} onClick={() => setASupprimer(region)}><Trash2 aria-hidden /></Button>
              </div></Td>
            </Tr>
          ))}
        </tbody>
      </Tableau>
      {formulaire && <FormulaireRegion initial={formulaire.initial} paysList={paysList} onClose={() => setFormulaire(null)} />}
      <ConfirmModal open={Boolean(aSupprimer)} title="Supprimer cette région ?" message={`« ${aSupprimer?.nom ?? ""} » sera supprimée. Ses villes resteront dans le référentiel sans région.`} confirmLabel="Supprimer" isPending={deleteRegion.isPending} onConfirm={supprimer} onCancel={() => setASupprimer(null)} />
    </div>
  );
}
