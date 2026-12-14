import { useEffect, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { TarifSalle, TarifSalleSaisie } from "@/api/salle";
import { useEnregistrerTarifsSalle } from "@/hooks/useSalle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/NativeSelect";
import { formatFcfa, formatSaisieMontant, parseMontant } from "@/lib/fcfa";
import { messageErreurApi } from "@/lib/erreurApi";
import { libellePlage, minutesDepuisSaisie, saisieDepuisMinutes } from "@/lib/heureSalle";

// Grille tarifaire d'une salle : le propriétaire définit ses propres formules. Au forfait, un prix pour
// la plage horaire entière (soirée de 18 h à 2 h) ; à l'heure, un prix par heure dans la plage.

interface LigneTarif {
  cle: string;
  id?: string;
  libelle: string;
  mode: "FORFAIT" | "HEURE";
  montant: string;
  debut: string;
  fin: string;
  dureeMin: string;
}

const MODELES: { libelle: string; mode: "FORFAIT" | "HEURE"; debut: string; fin: string }[] = [
  { libelle: "À l'heure", mode: "HEURE", debut: "08:00", fin: "22:00" },
  { libelle: "Demi-journée", mode: "FORFAIT", debut: "08:00", fin: "13:00" },
  { libelle: "Journée", mode: "FORFAIT", debut: "08:00", fin: "18:00" },
  { libelle: "Soirée", mode: "FORFAIT", debut: "18:00", fin: "02:00" },
];

let compteur = 0;
const nouvelleCle = () => `nouveau-${++compteur}`;

const depuisTarif = (tarif: TarifSalle): LigneTarif => ({
  cle: tarif.id,
  id: tarif.id,
  libelle: tarif.libelle,
  mode: tarif.mode,
  montant: String(tarif.montant),
  debut: saisieDepuisMinutes(tarif.heureDebut),
  fin: saisieDepuisMinutes(tarif.heureFin),
  dureeMin: tarif.dureeMinHeures ? String(tarif.dureeMinHeures) : "",
});

/** Convertit les lignes saisies ; renvoie un message d'erreur pour la première ligne incomplète. */
const versSaisie = (lignes: LigneTarif[]): { tarifs: TarifSalleSaisie[] } | { erreur: string } => {
  const tarifs: TarifSalleSaisie[] = [];
  for (const [index, ligne] of lignes.entries()) {
    const nom = ligne.libelle.trim() || `le tarif ${index + 1}`;
    const montant = Number(ligne.montant);
    const heureDebut = minutesDepuisSaisie(ligne.debut);
    const heureFin = minutesDepuisSaisie(ligne.fin);
    if (ligne.libelle.trim().length < 2) return { erreur: `Nommez le tarif ${index + 1}.` };
    if (!Number.isInteger(montant) || montant <= 0) return { erreur: `Indiquez le montant de « ${nom} ».` };
    if (heureDebut === null || heureFin === null) return { erreur: `Indiquez les heures de « ${nom} ».` };
    if (heureDebut === heureFin) return { erreur: `Le début et la fin de « ${nom} » doivent être différents.` };
    const dureeMin = ligne.dureeMin ? Number(ligne.dureeMin) : null;
    tarifs.push({ id: ligne.id, libelle: ligne.libelle.trim(), mode: ligne.mode, montant, heureDebut, heureFin, dureeMinHeures: ligne.mode === "HEURE" ? dureeMin : null });
  }
  return { tarifs };
};

export function TarifsSalle({ bienId, tarifs }: { bienId: string; tarifs: TarifSalle[] }) {
  const [lignes, setLignes] = useState<LigneTarif[]>(() => tarifs.map(depuisTarif));
  const enregistrer = useEnregistrerTarifsSalle(bienId);

  // Après un enregistrement, les identifiants des nouveaux tarifs viennent du serveur.
  useEffect(() => setLignes(tarifs.map(depuisTarif)), [tarifs]);

  const modifier = (cle: string, partiel: Partial<LigneTarif>) =>
    setLignes((actuelles) => actuelles.map((ligne) => (ligne.cle === cle ? { ...ligne, ...partiel } : ligne)));

  const ajouter = (modele?: (typeof MODELES)[number]) =>
    setLignes((actuelles) => [
      ...actuelles,
      { cle: nouvelleCle(), libelle: modele?.libelle ?? "", mode: modele?.mode ?? "FORFAIT", montant: "", debut: modele?.debut ?? "08:00", fin: modele?.fin ?? "18:00", dureeMin: "" },
    ]);

  const soumettre = () => {
    const resultat = versSaisie(lignes);
    if ("erreur" in resultat) {
      toast.error(resultat.erreur);
      return;
    }
    enregistrer.mutate(resultat.tarifs, {
      onSuccess: () => toast.success("Tarifs enregistrés"),
      onError: (error) => toast.error(messageErreurApi(error, "Les tarifs n'ont pas pu être enregistrés. Réessayez.")),
    });
  };

  return (
    <div className="space-y-4">
      {lignes.length === 0 && (
        <p className="text-body-m text-texte2">
          Aucun tarif : les visiteurs ne peuvent pas encore réserver. Ajoutez au moins une formule.
        </p>
      )}
      <ul className="space-y-3">
        {lignes.map((ligne) => (
          <li key={ligne.cle} className="rounded-card border border-filet p-4">
            <div className="grid gap-3 sm:grid-cols-[1fr_160px_auto]">
              <label className="block">
                <span className="mb-1 block text-caption font-semibold text-encre">Nom du tarif</span>
                <Input value={ligne.libelle} maxLength={60} onChange={(e) => modifier(ligne.cle, { libelle: e.target.value })} />
              </label>
              <label className="block">
                <span className="mb-1 block text-caption font-semibold text-encre">Facturation</span>
                <NativeSelect value={ligne.mode} onChange={(e) => modifier(ligne.cle, { mode: e.target.value as LigneTarif["mode"] })}>
                  <option value="FORFAIT">Au forfait</option>
                  <option value="HEURE">À l'heure</option>
                </NativeSelect>
              </label>
              <div className="flex items-end">
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  aria-label={`Retirer le tarif ${ligne.libelle || "sans nom"}`}
                  onClick={() => setLignes((actuelles) => actuelles.filter((l) => l.cle !== ligne.cle))}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-4">
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-caption font-semibold text-encre">{ligne.mode === "HEURE" ? "Prix par heure" : "Prix du forfait"}</span>
                <div className="relative">
                  <Input
                    inputMode="numeric"
                    value={formatSaisieMontant(ligne.montant)}
                    onChange={(e) => modifier(ligne.cle, { montant: String(parseMontant(e.target.value) ?? "") })}
                    className="pr-16"
                  />
                  <span aria-hidden className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-body-m text-texte2">FCFA</span>
                </div>
              </label>
              <label className="block">
                <span className="mb-1 block text-caption font-semibold text-encre">De</span>
                <Input type="time" step={900} value={ligne.debut} onChange={(e) => modifier(ligne.cle, { debut: e.target.value })} />
              </label>
              <label className="block">
                <span className="mb-1 block text-caption font-semibold text-encre">À</span>
                <Input type="time" step={900} value={ligne.fin} onChange={(e) => modifier(ligne.cle, { fin: e.target.value })} />
              </label>
            </div>
            {ligne.mode === "HEURE" && (
              <label className="mt-3 block max-w-48">
                <span className="mb-1 block text-caption font-semibold text-encre">Durée minimale (heures)</span>
                <Input inputMode="numeric" value={ligne.dureeMin} onChange={(e) => modifier(ligne.cle, { dureeMin: e.target.value.replace(/\D/g, "").slice(0, 2) })} />
              </label>
            )}
            {(() => {
              const debut = minutesDepuisSaisie(ligne.debut);
              const fin = minutesDepuisSaisie(ligne.fin);
              const montant = Number(ligne.montant);
              if (debut === null || fin === null || debut === fin || !montant) return null;
              return (
                <p className="mt-3 text-caption text-texte2">
                  {ligne.mode === "HEURE" ? `${formatFcfa(montant)} par heure, ` : `${formatFcfa(montant)} pour `}
                  {libellePlage(debut, fin)}
                </p>
              );
            })()}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        {MODELES.map((modele) => (
          <Button key={modele.libelle} type="button" size="sm" variant="outline" onClick={() => ajouter(modele)}>
            <Plus aria-hidden />
            {modele.libelle}
          </Button>
        ))}
        <Button type="button" size="sm" variant="ghost" onClick={() => ajouter()}>
          <Plus aria-hidden />
          Autre tarif
        </Button>
      </div>
      <div className="grid sm:justify-end">
        <Button type="button" onClick={soumettre} disabled={enregistrer.isPending}>
          {enregistrer.isPending && <Loader2 aria-hidden className="animate-spin" />}
          Enregistrer les tarifs
        </Button>
      </div>
    </div>
  );
}
