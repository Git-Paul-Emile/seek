import { useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { Charge, ChargeSaisie, Periode, StatutCharge } from "@/api/charge";
import { useCategoriesCharges, useCreerCharge, useModifierCharge } from "@/hooks/useCharges";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/NativeSelect";
import { SheetDialog } from "@/components/ui/SheetDialog";
import { Switch } from "@/components/ui/Switch";
import { Textarea } from "@/components/ui/textarea";
import { formatSaisieMontant, parseMontant } from "@/lib/fcfa";
import { messageErreurApi } from "@/lib/erreurApi";
import { LIBELLE_PERIODICITE, PERIODES, STATUT_CHARGE } from "@/lib/charges";

// Ajout ou modification d'une charge. Une dépense ponctuelle n'a ni échéance ni statut :
// sa date est celle de la dépense. Chaque enregistrement est tracé dans l'historique de la charge.

const aujourdhuiLocal = () => {
  const maintenant = new Date();
  return new Date(maintenant.getTime() - maintenant.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

export function FormulaireCharge({ initial, onClose }: { initial?: Charge; onClose: () => void }) {
  const { data: categories = [], isLoading: chargementCategories } = useCategoriesCharges();
  const creer = useCreerCharge();
  const modifier = useModifierCharge();

  const [nom, setNom] = useState(initial?.nom ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [categorieId, setCategorieId] = useState(initial?.categorie.id ?? "");
  const [fournisseur, setFournisseur] = useState(initial?.fournisseur ?? "");
  const [montant, setMontant] = useState(initial ? String(initial.montant) : "");
  const [ponctuelle, setPonctuelle] = useState(initial?.periodicite === "PONCTUELLE");
  const [periode, setPeriode] = useState<Periode>(initial && initial.periodicite !== "PONCTUELLE" ? initial.periodicite : "MOIS");
  const [dateDebut, setDateDebut] = useState(initial?.dateDebut ?? aujourdhuiLocal());
  const [prochaineEcheance, setProchaineEcheance] = useState(initial?.prochaineEcheance ?? "");
  const [statut, setStatut] = useState<StatutCharge>(initial?.statut ?? "ACTIF");
  const [dateFin, setDateFin] = useState(initial?.dateFin ?? "");
  const enCours = creer.isPending || modifier.isPending;

  const erreur =
    nom.trim().length < 2
      ? "Nommez la charge."
      : !categorieId
        ? "Choisissez une catégorie."
        : !fournisseur.trim()
          ? "Indiquez le fournisseur."
          : !(Number(montant) >= 1)
            ? "Indiquez un montant positif."
            : !dateDebut
              ? ponctuelle ? "Indiquez la date de la dépense." : "Indiquez la date de début."
              : !ponctuelle && !prochaineEcheance
                ? "Indiquez la prochaine échéance."
                : !ponctuelle && prochaineEcheance < dateDebut
                  ? "La prochaine échéance ne peut pas précéder la date de début."
                  : !ponctuelle && statut === "RESILIE" && !dateFin
                    ? "Indiquez la date de fin."
                    : !ponctuelle && statut === "RESILIE" && dateFin < dateDebut
                      ? "La date de fin ne peut pas précéder la date de début."
                      : null;

  const enregistrer = () => {
    if (erreur) return;
    const saisie: ChargeSaisie = {
      nom: nom.trim(),
      description: description.trim() || null,
      categorieId,
      fournisseur: fournisseur.trim(),
      montant: Number(montant),
      periodicite: ponctuelle ? "PONCTUELLE" : periode,
      dateDebut,
      prochaineEcheance: ponctuelle ? null : prochaineEcheance,
      statut: ponctuelle ? "ACTIF" : statut,
      dateFin: !ponctuelle && statut === "RESILIE" ? dateFin : null,
    };
    const options = {
      onSuccess: () => {
        toast.success(initial ? "Charge modifiée" : "Charge enregistrée");
        onClose();
      },
      onError: (error: unknown) => toast.error(messageErreurApi(error, "La charge n'a pas pu être enregistrée. Réessayez.")),
    };
    if (initial) modifier.mutate({ id: initial.id, saisie }, options);
    else creer.mutate(saisie, options);
  };

  return (
    <SheetDialog
      open
      onOpenChange={(ouvert) => !ouvert && onClose()}
      title={initial ? `Modifier « ${initial.nom} »` : "Nouvelle charge"}
      description={initial ? "L'état actuel est conservé dans l'historique de la charge." : undefined}
    >
      <div className="space-y-4">
        <FormField label="Nom">
          <Input value={nom} maxLength={80} placeholder="Hébergement backend" onChange={(e) => setNom(e.target.value)} />
        </FormField>
        <FormField label="Description" hint="(facultatif)">
          <Textarea value={description} maxLength={500} placeholder="À quoi sert ce service" onChange={(e) => setDescription(e.target.value)} />
        </FormField>
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Catégorie">
            <NativeSelect value={categorieId} onChange={(e) => setCategorieId(e.target.value)} disabled={chargementCategories}>
              <option value="">Choisir</option>
              {categories.map((categorie) => (
                <option key={categorie.id} value={categorie.id}>{categorie.nom}</option>
              ))}
            </NativeSelect>
          </FormField>
          <FormField label="Fournisseur">
            <Input value={fournisseur} maxLength={80} placeholder="Render, Cloudinary…" onChange={(e) => setFournisseur(e.target.value)} />
          </FormField>
        </div>
        {!chargementCategories && categories.length === 0 && (
          <p className="text-body-m text-encre">
            Aucune catégorie : <Link to="/admin/charges/categories" className="font-semibold text-baobab hover:underline">créez-en une</Link> d'abord.
          </p>
        )}

        <Switch label="Dépense ponctuelle (ne se répète pas)" checked={ponctuelle} onChange={setPonctuelle} />

        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label={ponctuelle ? "Montant (FCFA)" : "Montant par période (FCFA)"}>
            <Input inputMode="numeric" value={formatSaisieMontant(montant)} onChange={(e) => setMontant(String(parseMontant(e.target.value) ?? ""))} />
          </FormField>
          {!ponctuelle && (
            <FormField label="Périodicité">
              <NativeSelect value={periode} onChange={(e) => setPeriode(e.target.value as Periode)}>
                {PERIODES.map((p) => (
                  <option key={p} value={p}>{LIBELLE_PERIODICITE[p]}</option>
                ))}
              </NativeSelect>
            </FormField>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label={ponctuelle ? "Date de la dépense" : "Date de début"}>
            <Input type="date" value={dateDebut} onChange={(e) => setDateDebut(e.target.value)} />
          </FormField>
          {!ponctuelle && (
            <FormField label="Prochaine échéance" help="Rappel par e-mail 7 jours avant, 3 jours avant et le jour même.">
              <Input type="date" min={dateDebut || undefined} value={prochaineEcheance} onChange={(e) => setProchaineEcheance(e.target.value)} />
            </FormField>
          )}
        </div>

        {!ponctuelle && (
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Statut">
              <NativeSelect value={statut} onChange={(e) => setStatut(e.target.value as StatutCharge)}>
                {(Object.keys(STATUT_CHARGE) as StatutCharge[]).map((s) => (
                  <option key={s} value={s}>{STATUT_CHARGE[s].label}</option>
                ))}
              </NativeSelect>
            </FormField>
            {statut === "RESILIE" && (
              <FormField label="Date de fin" help="Plus comptée dans les totaux à partir de ce jour.">
                <Input type="date" min={dateDebut || undefined} value={dateFin} onChange={(e) => setDateFin(e.target.value)} />
              </FormField>
            )}
          </div>
        )}
        {!ponctuelle && statut === "SUSPENDU" && (
          <p className="text-caption text-texte2">Une charge suspendue sort des totaux tout de suite et ne déclenche plus de rappel.</p>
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
