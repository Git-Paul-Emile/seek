import { useState, type FormEvent } from "react";
import { Check, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAdminFormules, useAdminCreateFormule, useAdminUpdateFormule, useAdminDeleteFormule, type FormulePremiumFull } from "@/hooks/usePremium";
import { Button } from "@/components/ui/button";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/input";
import { SheetDialog } from "@/components/ui/SheetDialog";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Switch } from "@/components/ui/Switch";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/brand/EmptyState";
import { BlocChargement, CarteAdmin, EnTeteAdmin } from "@/components/admin/table/Tableau";
import { formatMontant } from "@/lib/fcfa";
import { messageErreurApi } from "@/lib/erreurApi";

// Formules de mise en avant (Finances · Formules premium) : une carte par formule, comme les
// offres vues par le propriétaire, et un formulaire en fenêtre.

const FORMULE_VIDE: Partial<FormulePremiumFull> = {
  code: "",
  nom: "",
  dureeJours: 7,
  prix: 5000,
  accroche: "",
  description: "",
  idealPour: [],
  populer: false,
  actif: true,
  ordre: 1,
};

interface ErreursFormule {
  code?: string;
  nom?: string;
  dureeJours?: string;
  prix?: string;
}

function FormulaireFormule({ initial, onClose }: { initial: Partial<FormulePremiumFull>; onClose: () => void }) {
  const create = useAdminCreateFormule();
  const update = useAdminUpdateFormule();
  const [form, setForm] = useState<Partial<FormulePremiumFull>>(initial);
  const [idealPour, setIdealPour] = useState((initial.idealPour ?? []).join("\n"));
  const [erreurs, setErreurs] = useState<ErreursFormule>({});
  const enCours = create.isPending || update.isPending;
  const listeIdealPour = idealPour.split("\n").map((ligne) => ligne.trim()).filter(Boolean);

  const champ = <K extends keyof FormulePremiumFull>(cle: K, valeur: FormulePremiumFull[K]) => setForm((actuel) => ({ ...actuel, [cle]: valeur }));

  const enregistrer = (event: FormEvent) => {
    event.preventDefault();
    const nouvelles: ErreursFormule = {
      code: form.code?.trim() ? undefined : "Indiquez un code court, par exemple BASIC.",
      nom: form.nom?.trim() ? undefined : "Indiquez le nom affiché aux propriétaires.",
      dureeJours: (form.dureeJours ?? 0) > 0 ? undefined : "La durée compte au moins un jour.",
      prix: (form.prix ?? -1) >= 0 ? undefined : "Le prix est un montant positif en FCFA.",
    };
    setErreurs(nouvelles);
    if (Object.values(nouvelles).some(Boolean)) return;

    const data = { ...form, idealPour: idealPour.split("\n").map((ligne) => ligne.trim()).filter(Boolean) };
    const options = {
      onSuccess: () => {
        toast.success(form.id ? "Formule modifiée" : "Formule ajoutée");
        onClose();
      },
      onError: (error: unknown) => toast.error(messageErreurApi(error, "La formule n'a pas pu être enregistrée. Réessayez.")),
    };
    if (form.id) update.mutate({ id: form.id, data }, options);
    else create.mutate(data, options);
  };

  return (
    <SheetDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={form.id ? "Modifier la formule" : "Ajouter une formule"}
      description="Configurez l’offre et vérifiez son rendu avant de l’enregistrer."
      className="sm:max-w-5xl"
    >
      <form onSubmit={enregistrer} noValidate className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(280px,0.8fr)]">
          <section className="space-y-4" aria-label="Informations de la formule">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Code" error={erreurs.code}>
                <Input value={form.code ?? ""} onChange={(event) => champ("code", event.target.value.toUpperCase())} placeholder="BASIC" className="font-mono uppercase" />
              </FormField>
              <FormField label="Nom" error={erreurs.nom}>
                <Input value={form.nom ?? ""} onChange={(event) => champ("nom", event.target.value)} placeholder="Formule Basic" />
              </FormField>
              <FormField label="Durée en jours" error={erreurs.dureeJours}>
                <Input type="number" min={1} value={form.dureeJours ?? ""} onChange={(event) => champ("dureeJours", Number(event.target.value))} />
              </FormField>
              <FormField label="Prix en FCFA" error={erreurs.prix}>
                <Input type="number" min={0} value={form.prix ?? ""} onChange={(event) => champ("prix", Number(event.target.value))} />
              </FormField>
            </div>
            <FormField label="Accroche" hint="Facultatif">
              <Input value={form.accroche ?? ""} onChange={(event) => champ("accroche", event.target.value)} placeholder="Idéal pour commencer" />
            </FormField>
            <FormField label="Description" hint="Facultatif">
              <Textarea rows={2} value={form.description ?? ""} onChange={(event) => champ("description", event.target.value)} placeholder="Présentez les avantages de cette formule." />
            </FormField>
            <FormField label="Idéal pour" help="Une raison par ligne, affichée en liste sur l'offre.">
              <Textarea rows={3} value={idealPour} onChange={(event) => setIdealPour(event.target.value)} placeholder={"Petits propriétaires\nPremière annonce"} />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-[1fr_1.4fr] sm:items-end">
              <FormField label="Ordre d'affichage" help="Les plus petits nombres s'affichent en premier.">
                <Input type="number" min={0} value={form.ordre ?? 1} onChange={(event) => champ("ordre", Number(event.target.value))} />
              </FormField>
              <div className="grid gap-1 rounded-control border border-filet px-3 py-2">
                <Switch label="Mise en avant « Populaire »" checked={form.populer ?? false} onChange={(populer) => champ("populer", populer)} />
                <Switch label="Proposée aux propriétaires" checked={form.actif ?? true} onChange={(actif) => champ("actif", actif)} />
              </div>
            </div>
          </section>

          <aside className="rounded-[18px] bg-[#F3F4F3] p-4 sm:p-5" aria-label="Aperçu de la formule">
            <p className="mb-3 text-body-m font-semibold text-texte2">Aperçu de l’offre</p>
            <article className={`flex h-full min-h-[410px] flex-col p-5 ${form.populer ? "bg-[#FFC233] text-[#1F2937]" : "bg-white text-[#1F2937]"}`}>
              <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[#64748B]">{form.code || "CODE"}</p>
              <h3 className="mt-2 font-display text-h3 font-bold">{form.nom || "Nom de la formule"}</h3>
              {form.populer && <span className="mt-2 w-fit rounded-full bg-[#1F2937] px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-white">Populaire</span>}
              <p className="mt-5 font-display text-[32px] font-semibold leading-tight">{formatMontant(Number(form.prix ?? 0))}<span className="ml-1 text-body-m font-medium">FCFA</span></p>
              <p className="mt-1 text-[13px] text-[#64748B]">Pour {form.dureeJours || 0} jours</p>
              <p className="mt-4 min-h-10 text-[14px] leading-5 text-[#475569]">{form.accroche || form.description || "Ajoutez une accroche pour présenter cette formule."}</p>
              <div className="mt-4 bg-white/55 px-3 py-2 text-[13px] font-medium">Mise en avant premium</div>
              <ul className="mt-4 flex-1 space-y-2 text-[13px] text-[#374151]">
                {(listeIdealPour.length ? listeIdealPour.slice(0, 5) : ["Ajoutez les avantages de l'offre"]).map((avantage, index) => (
                  <li key={`${avantage}-${index}`} className="flex items-start gap-2">
                    <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-baobab" />
                    <span>{avantage}</span>
                  </li>
                ))}
              </ul>
              <span className="mt-5 inline-flex h-10 items-center justify-center rounded-full bg-[#1F2937] px-4 text-[13px] font-semibold text-white">Choisir cette formule</span>
            </article>
          </aside>
        </div>

        <div className="grid gap-3 border-t border-filet pt-5 sm:grid-cols-2">
          <Button type="button" variant="outline" onClick={onClose}>Annuler</Button>
          <Button type="submit" disabled={enCours}>
            {enCours && <Loader2 aria-hidden className="animate-spin" />}
            {form.id ? "Enregistrer la formule" : "Ajouter la formule"}
          </Button>
        </div>
      </form>
    </SheetDialog>
  );
}

export default function FormulesPremium() {
  const { data: formules = [], isLoading } = useAdminFormules();
  const suppression = useAdminDeleteFormule();
  const [formulaire, setFormulaire] = useState<Partial<FormulePremiumFull> | null>(null);
  const [aSupprimer, setASupprimer] = useState<FormulePremiumFull | null>(null);

  const supprimer = () => {
    if (!aSupprimer) return;
    suppression.mutate(aSupprimer.id, {
      onSuccess: () => toast.success("Formule supprimée"),
      onError: (error) => toast.error(messageErreurApi(error, "La formule n'a pas pu être supprimée.")),
      onSettled: () => setASupprimer(null),
    });
  };

  return (
    <div className="space-y-6">
      <EnTeteAdmin
        titre="Formules premium"
        description="Les offres de mise en avant proposées aux propriétaires."
        actions={
          <Button onClick={() => setFormulaire(FORMULE_VIDE)}>
            <Plus aria-hidden />
            Ajouter une formule
          </Button>
        }
      />

      {isLoading ? (
        <BlocChargement label="Chargement des formules" />
      ) : formules.length === 0 ? (
        <CarteAdmin>
          <EmptyState titre="Aucune formule" texte="Ajoutez une première formule pour permettre aux propriétaires de mettre leurs annonces en avant." illustration="villa" />
        </CarteAdmin>
      ) : (
        <ul className="grid items-stretch gap-4 md:grid-cols-2 xl:grid-cols-4">
          {formules.map((formule) => (
            <li key={formule.id} className={`flex min-h-[470px] flex-col p-5 ${formule.populer ? "bg-[#FFC233]" : "border border-filet bg-[#F3F4F3]"}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {formule.populer && <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#7A4D00]">Populaire</span>}
                    {formule.actif ? (
                      <StatusBadge tone="positif" size="sm">Proposée</StatusBadge>
                    ) : (
                      <StatusBadge tone="neutre" size="sm">Masquée</StatusBadge>
                    )}
                  </div>
                  <h2 className="mt-2 font-display text-h3 font-bold text-[#1F2937]">{formule.nom}</h2>
                  <p className="text-[12px] font-medium uppercase tracking-wide text-[#64748B]">{formule.code}</p>
                </div>
                <Button size="icon-sm" variant="ghost" aria-label={`Supprimer ${formule.nom}`} onClick={() => setASupprimer(formule)} className="shrink-0 text-[#475569] hover:text-red-700">
                  <Trash2 aria-hidden />
                </Button>
              </div>

              <div className="mt-5">
                <p className="font-display text-[30px] font-semibold leading-tight text-[#1F2937]">{formatMontant(formule.prix)} <span className="text-[14px] font-medium">FCFA</span></p>
                <p className="mt-1 text-[13px] text-[#64748B]">Pour {formule.dureeJours} jours</p>
              </div>

              <div className="mt-4 min-h-[88px] bg-white/55 px-3 py-3">
                <p className="text-[14px] font-medium leading-5 text-[#374151]">{formule.accroche || formule.description || "Mise en avant de votre annonce sur Seek."}</p>
              </div>

              <Button onClick={() => setFormulaire(formule)} className="mt-3 h-9 rounded-full bg-[#1F2937] text-[13px] text-white hover:bg-[#374151]">
                Modifier la formule
              </Button>

              <div className="mt-5 border-t border-[#1F2937]/10 pt-4">
                <p className="text-[12px] font-semibold text-[#374151]">Inclus dans la formule</p>
                <ul className="mt-3 space-y-2 text-[12px] leading-4 text-[#475569]">
                  {(formule.idealPour?.length ? formule.idealPour : ["Mise en avant premium"]).map((avantage, index) => (
                    <li key={`${formule.id}-${index}`} className="flex items-start gap-2">
                      <Check aria-hidden className="mt-0.5 size-3.5 shrink-0 text-baobab" />
                      <span>{avantage}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ul>
      )}

      {formulaire && <FormulaireFormule key={formulaire.id ?? "nouvelle"} initial={formulaire} onClose={() => setFormulaire(null)} />}
      <ConfirmModal
        open={Boolean(aSupprimer)}
        title="Supprimer cette formule ?"
        message={`« ${aSupprimer?.nom ?? ""} » ne sera plus proposée. Les promotions déjà payées restent dans l'historique.`}
        confirmLabel="Supprimer"
        isPending={suppression.isPending}
        onConfirm={supprimer}
        onCancel={() => setASupprimer(null)}
      />
    </div>
  );
}
