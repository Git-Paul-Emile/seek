import { useState } from "react";
import { Link } from "react-router-dom";
import { Eye, FolderCog, Pencil, Plus, XCircle } from "lucide-react";
import { toast } from "sonner";
import type { Charge, FiltresCharges, Periode, StatutCharge } from "@/api/charge";
import { useCategoriesCharges, useCharges, useResilierCharge, useResumeCharges } from "@/hooks/useCharges";
import { FormulaireCharge } from "@/components/admin/charges/FormulaireCharge";
import { DetailCharge, MontantEquivalent } from "@/components/admin/charges/DetailCharge";
import {
  EnTeteAdmin,
  FiltresStatut,
  LigneChargement,
  LigneMessage,
  RechercheAdmin,
  SectionAdmin,
  Tableau,
  Td,
  TeteTableau,
  Th,
  Tr,
} from "@/components/admin/table/Tableau";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatFcfa } from "@/lib/fcfa";
import { jourLisible } from "@/lib/dates";
import { messageErreurApi } from "@/lib/erreurApi";
import { LIBELLE_PERIODE, LIBELLE_PERIODICITE, PAR_PERIODE, PERIODES, STATUT_CHARGE, libelleDelai } from "@/lib/charges";

// Charges de Seek (Finances) : services payants et dépenses ponctuelles, avec leur coût calculé
// sur chaque période. Informatif : aucun paiement n'est suivi, seules les échéances font l'objet de rappels.

type FiltreStatut = "TOUS" | StatutCharge;
type FiltreType = "TOUS" | "RECURRENTES" | "PONCTUELLES";

const aujourdhuiLocal = () => {
  const maintenant = new Date();
  return new Date(maintenant.getTime() - maintenant.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

function TotauxCollectifs() {
  const { data } = useResumeCharges();
  if (!data) return null;
  return (
    <SectionAdmin
      titre="Coût de toutes les charges actives"
      description={`Montants estimés à partir des charges actives au ${jourLisible(data.aujourdhui)}, sur la base 1 an = 365 jours = 52 semaines = 12 mois.`}
      className="mb-6"
    >
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {PERIODES.map((periode) => (
          <div key={periode} className="rounded-control bg-surface p-4">
            <dt className="text-body-m text-texte2">{LIBELLE_PERIODE[periode]} (estimé)</dt>
            <dd className="mt-1 font-display text-h3 font-bold tabular-nums text-encre">{formatFcfa(data.totauxEstimes[periode])}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-body-m text-texte2">
        {data.servicesActifs} service{data.servicesActifs > 1 ? "s" : ""} actif{data.servicesActifs > 1 ? "s" : ""}.
        Dépenses ponctuelles (montants réels saisis) : <strong className="text-encre">{formatFcfa(data.ponctuelles.moisEnCours)}</strong> ce mois-ci,{" "}
        <strong className="text-encre">{formatFcfa(data.ponctuelles.anneeEnCours)}</strong> cette année. Elles ne sont pas comptées dans les totaux ci-dessus.
      </p>
      <p className="mt-2 text-body-m text-texte2">
        Frais de versement des loyers payés par Seek (montants réels) : <strong className="text-encre">{formatFcfa(data.fraisVersements.moisEnCours)}</strong> ce mois-ci,{" "}
        <strong className="text-encre">{formatFcfa(data.fraisVersements.anneeEnCours)}</strong> cette année. Leur estimation,{" "}
        {formatFcfa(data.fraisVersements.estimationMensuelle)} par mois (moyenne des 90 derniers jours), est comprise dans les totaux.
      </p>
    </SectionAdmin>
  );
}

function ResiliationCharge({ charge, onClose }: { charge: Charge; onClose: () => void }) {
  const resilier = useResilierCharge();
  const [dateFin, setDateFin] = useState(() => {
    const aujourdhui = aujourdhuiLocal();
    return aujourdhui < charge.dateDebut ? charge.dateDebut : aujourdhui;
  });
  return (
    <ConfirmModal
      title={`Supprimer « ${charge.nom} » ?`}
      message={
        <div className="space-y-3">
          <p>La charge est résiliée : elle n'est plus comptée dans les totaux à partir de la date de fin. Son historique est conservé.</p>
          <FormField label="Date de fin">
            <Input type="date" min={charge.dateDebut} value={dateFin} onChange={(e) => setDateFin(e.target.value)} />
          </FormField>
        </div>
      }
      confirmLabel="Résilier"
      variant="danger"
      isPending={resilier.isPending}
      onCancel={onClose}
      onConfirm={() =>
        dateFin &&
        resilier.mutate(
          { id: charge.id, dateFin },
          {
            onSuccess: () => {
              toast.success("Charge résiliée");
              onClose();
            },
            onError: (error) => toast.error(messageErreurApi(error, "La charge n'a pas pu être résiliée.")),
          },
        )
      }
    />
  );
}

export default function ChargesPage() {
  const [recherche, setRecherche] = useState("");
  const [statut, setStatut] = useState<FiltreStatut>("TOUS");
  const [type, setType] = useState<FiltreType>("TOUS");
  const [categorieId, setCategorieId] = useState("TOUTES");
  const [periode, setPeriode] = useState<Periode>("MOIS");
  const [formulaire, setFormulaire] = useState<{ initial?: Charge } | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [aResilier, setAResilier] = useState<Charge | null>(null);

  const { data: categories = [] } = useCategoriesCharges();
  const filtres: FiltresCharges = {
    ...(recherche.trim() ? { recherche: recherche.trim() } : {}),
    ...(statut !== "TOUS" ? { statut } : {}),
    ...(type !== "TOUS" ? { ponctuelle: type === "PONCTUELLES" } : {}),
    ...(categorieId !== "TOUTES" ? { categorieId } : {}),
  };
  const { data: charges = [], isLoading, isError } = useCharges(filtres);

  return (
    <div>
      <EnTeteAdmin
        titre="Charges"
        description="Services payants et dépenses de Seek, avec leur coût sur chaque période."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/admin/charges/categories">
                <FolderCog aria-hidden />
                Catégories
              </Link>
            </Button>
            <Button onClick={() => setFormulaire({})}>
              <Plus aria-hidden />
              Nouvelle charge
            </Button>
          </>
        }
      />

      <TotauxCollectifs />

      <div className="mb-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div className="flex flex-wrap items-end gap-3">
          <RechercheAdmin value={recherche} onChange={setRecherche} placeholder="Nom ou fournisseur" label="Rechercher une charge" />
          <FiltresStatut<FiltreStatut>
            label="Statut"
            valeur={statut}
            onChange={setStatut}
            options={[
              { valeur: "TOUS", label: "Tous les statuts" },
              { valeur: "ACTIF", label: "Actif" },
              { valeur: "SUSPENDU", label: "Suspendu" },
              { valeur: "RESILIE", label: "Résilié" },
            ]}
          />
          <FiltresStatut<FiltreType>
            label="Type"
            valeur={type}
            onChange={setType}
            options={[
              { valeur: "TOUS", label: "Toutes les charges" },
              { valeur: "RECURRENTES", label: "Récurrentes" },
              { valeur: "PONCTUELLES", label: "Dépenses ponctuelles" },
            ]}
          />
          <FiltresStatut<string>
            label="Catégorie"
            valeur={categorieId}
            onChange={setCategorieId}
            options={[{ valeur: "TOUTES", label: "Toutes les catégories" }, ...categories.map((c) => ({ valeur: c.id, label: c.nom }))]}
          />
        </div>
        <SegmentedControl<Periode>
          label="Période des équivalents"
          value={periode}
          onChange={setPeriode}
          options={PERIODES.map((p) => ({ value: p, label: LIBELLE_PERIODE[p] }))}
        />
      </div>

      <Tableau label="Charges">
        <TeteTableau>
          <Th>Service</Th>
          <Th>Catégorie</Th>
          <Th alignement="droite">Montant saisi</Th>
          <Th alignement="droite">Coût {PAR_PERIODE[periode]}</Th>
          <Th>Prochaine échéance</Th>
          <Th>Statut</Th>
          <Th alignement="droite">Actions</Th>
        </TeteTableau>
        <tbody>
          {isLoading ? (
            <LigneChargement colonnes={7} label="Chargement des charges" />
          ) : isError ? (
            <LigneMessage colonnes={7}>Les charges n'ont pas pu être chargées.</LigneMessage>
          ) : charges.length === 0 ? (
            <LigneMessage colonnes={7}>Aucune charge. Ajoutez les services payants utilisés par Seek.</LigneMessage>
          ) : (
            charges.map((charge) => (
              <Tr key={charge.id}>
                <Td>
                  <span className="font-semibold">{charge.nom}</span>
                  <span className="block text-caption text-texte2">{charge.fournisseur}</span>
                </Td>
                <Td>{charge.categorie.nom}</Td>
                <Td montant>
                  {formatFcfa(charge.montant)}
                  <span className="block text-caption font-normal text-texte2">
                    {charge.periodicite === "PONCTUELLE" ? `Ponctuelle, ${jourLisible(charge.dateDebut)}` : LIBELLE_PERIODICITE[charge.periodicite]}
                  </span>
                </Td>
                <Td alignement="droite" className="tabular-nums">
                  {charge.equivalents ? (
                    <>
                      <MontantEquivalent valeur={charge.equivalents[periode]} />
                      {!charge.estActive && <span className="block text-caption text-texte2">hors totaux</span>}
                    </>
                  ) : (
                    <span className="text-texte2">Non récurrente</span>
                  )}
                </Td>
                <Td>
                  {charge.prochaineEcheance && charge.estActive ? (
                    <>
                      {jourLisible(charge.prochaineEcheance)}
                      {charge.joursAvantEcheance !== null && (
                        <span className={`block text-caption ${charge.joursAvantEcheance <= 7 ? "font-semibold text-encre" : "text-texte2"}`}>
                          {libelleDelai(charge.joursAvantEcheance)}
                        </span>
                      )}
                    </>
                  ) : charge.dateFin ? (
                    <span className="text-texte2">Fin le {jourLisible(charge.dateFin)}</span>
                  ) : (
                    <span className="text-texte2">Aucune</span>
                  )}
                </Td>
                <Td>
                  {charge.periodicite === "PONCTUELLE" ? (
                    <StatusBadge tone="neutre">Ponctuelle</StatusBadge>
                  ) : (
                    <StatusBadge tone={STATUT_CHARGE[charge.statut].tone}>{STATUT_CHARGE[charge.statut].label}</StatusBadge>
                  )}
                </Td>
                <Td alignement="droite">
                  <div className="flex justify-end gap-2">
                    <Button size="icon-sm" variant="outline" aria-label={`Voir ${charge.nom}`} onClick={() => setDetailId(charge.id)}>
                      <Eye aria-hidden />
                    </Button>
                    <Button size="icon-sm" variant="outline" aria-label={`Modifier ${charge.nom}`} onClick={() => setFormulaire({ initial: charge })}>
                      <Pencil aria-hidden />
                    </Button>
                    {charge.periodicite !== "PONCTUELLE" && charge.statut !== "RESILIE" && (
                      <Button size="icon-sm" variant="outline" aria-label={`Supprimer ${charge.nom}`} onClick={() => setAResilier(charge)}>
                        <XCircle aria-hidden />
                      </Button>
                    )}
                  </div>
                </Td>
              </Tr>
            ))
          )}
        </tbody>
      </Tableau>
      <p className="mt-3 text-caption text-texte2">
        Coût de la période choisie : sans ≈, le montant saisi ; avec ≈, une estimation par conversion. Une dépense ponctuelle n'a pas d'équivalent périodique.
      </p>

      {formulaire && <FormulaireCharge initial={formulaire.initial} onClose={() => setFormulaire(null)} />}
      {detailId && <DetailCharge chargeId={detailId} onClose={() => setDetailId(null)} />}
      {aResilier && <ResiliationCharge charge={aResilier} onClose={() => setAResilier(null)} />}
    </div>
  );
}
