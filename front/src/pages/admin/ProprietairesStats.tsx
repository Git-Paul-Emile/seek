import { Link } from "react-router-dom";
import { format } from "date-fns";
import { ArrowRight, CalendarDays, Hourglass, IdCard, MapPin, TrendingUp, UserCheck, Users, UserX, type LucideIcon } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";
import { useProprietairesStats } from "@/hooks/useStats";
import type { ProprietaireStats } from "@/api/stats";
import { SkKpiCards } from "@/components/ui/Skeleton";
import { StatusBadge, type StatusTone } from "@/components/ui/StatusBadge";
import { PropertyIllustration } from "@/components/brand/PropertyIllustration";
import { EmptyState } from "@/components/brand/EmptyState";
import { BlocChargement, CarteAdmin, EnTeteAdmin, Initiales } from "@/components/admin/table/Tableau";

// Vue d'ensemble des propriétaires : chiffres clés (planche 24), répartitions en barres
// horizontales comme le tableau de bord, puis les classements.

const VERIFICATION: Record<string, { label: string; tone: StatusTone }> = {
  NOT_VERIFIED: { label: "Non vérifié", tone: "neutre" },
  PENDING: { label: "À vérifier", tone: "attente" },
  VERIFIED: { label: "Vérifié", tone: "positif" },
  REJECTED: { label: "Refusé", tone: "arret" },
};

const verificationDe = (statut: string) => VERIFICATION[statut] ?? { label: statut, tone: "neutre" as const };

const COULEUR_VERIFICATION: Record<string, string> = {
  PENDING: "#FFC233",
  VERIFIED: "#0A5C43",
  NOT_VERIFIED: "#82DDBA",
  REJECTED: "#7F908A",
};

function CarteResumeProprietaire({
  icone: Icon,
  titre,
  valeur,
  lien,
  action,
  illustration,
  jaune = false,
}: {
  icone: LucideIcon;
  titre: string;
  valeur: number;
  lien: string;
  action: string;
  illustration: "appartement" | "villa" | "bureau" | "terrain";
  jaune?: boolean;
}) {
  return (
    <Link
      to={lien}
      aria-label={`${titre} : ${valeur}. ${action}`}
      className={`group relative block min-h-[142px] overflow-hidden rounded-[18px] border p-4 shadow-[0_3px_14px_rgba(12,31,24,0.05)] transition-shadow hover:shadow-[0_6px_20px_rgba(12,31,24,0.1)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-baobab sm:p-5 ${
        jaune ? "border-[#FFC233] bg-[#FFC233]" : "border-filet bg-white"
      }`}
    >
      <div aria-hidden className={`pointer-events-none absolute -bottom-9 -right-6 size-32 rounded-tl-full ${jaune ? "bg-white/40" : "bg-baobab-100/75"}`} />
      <div aria-hidden className="pointer-events-none absolute bottom-0 right-0 h-[88px] w-28 opacity-50">
        <PropertyIllustration kind={illustration} fit="contain" />
      </div>
      <div className="relative z-10 flex items-center gap-3">
        <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${jaune ? "bg-encre text-[#FFC233]" : "bg-baobab-100 text-baobab"}`}>
          <Icon aria-hidden className="size-5" strokeWidth={1.9} />
        </span>
        <h2 className="text-body-m font-medium text-encre">{titre}</h2>
      </div>
      <p className="relative z-10 mt-2 font-display text-[30px] font-bold leading-9 text-encre">{valeur}</p>
      <span className="relative z-10 inline-flex items-center gap-1 text-body-m font-semibold text-baobab group-hover:underline">
        {action} <ArrowRight aria-hidden className="size-4" />
      </span>
    </Link>
  );
}

function CadreStatistique({ titre, icone: Icon, children }: { titre: string; icone: LucideIcon; children: React.ReactNode }) {
  return (
    <section className="rounded-[18px] border border-filet bg-white p-4 shadow-[0_3px_14px_rgba(12,31,24,0.05)] sm:p-5" aria-label={titre}>
      <h2 className="mb-4 flex items-center gap-2.5 font-display text-title font-bold text-encre">
        <Icon aria-hidden className="size-5 shrink-0 text-baobab" strokeWidth={2.2} />
        {titre}
      </h2>
      {children}
    </section>
  );
}

function Barres({ barres, vide }: { barres: { libelle: string; valeur: number }[]; vide: string }) {
  const max = Math.max(...barres.map(({ valeur }) => valeur), 0);
  if (max === 0) return <p className="rounded-control bg-surface p-6 text-center text-body-m text-texte2">{vide}</p>;
  return (
    <ul className="space-y-3">
      {barres.map(({ libelle, valeur }) => (
        <li key={libelle} className="grid grid-cols-[minmax(96px,30%)_1fr_auto] items-center gap-3 text-body-m">
          <span className="truncate text-encre">{libelle}</span>
          <span aria-hidden className="h-3 overflow-hidden rounded-full bg-surface">
            <span className="block h-full rounded-full bg-baobab" style={{ width: `${(valeur / max) * 100}%` }} />
          </span>
          <span className="w-10 text-right font-semibold tabular-nums text-encre">{valeur}</span>
        </li>
      ))}
    </ul>
  );
}

function RepartitionVerifications({ statuts }: { statuts: ProprietaireStats["byStatutVerification"] }) {
  const donnees = Object.entries(COULEUR_VERIFICATION).map(([statut, couleur]) => ({
    statut,
    couleur,
    libelle: verificationDe(statut).label,
    valeur: statuts.find((element) => element.statut === statut)?.count ?? 0,
  }));
  const total = donnees.reduce((somme, element) => somme + element.valeur, 0);

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:gap-6">
      <div
        className="relative flex size-36 shrink-0 items-center justify-center rounded-full"
        style={{ backgroundColor: total ? "transparent" : "#E3EFE9" }}
        role="img"
        aria-label={`Répartition de ${total} propriétaires selon la vérification d'identité`}
      >
        <div className="absolute inset-0">
          {total > 0 && (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={donnees} dataKey="valeur" nameKey="libelle" cx="50%" cy="50%" innerRadius={48} outerRadius={70} stroke="none">
                  {donnees.map(({ statut, couleur }) => <Cell key={statut} fill={couleur} />)}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>
        <div aria-hidden className="absolute inset-[22px] rounded-full bg-white" />
        <div className="relative z-10 text-center">
          <p className="font-display text-h2 font-bold leading-8 text-encre">{total}</p>
          <p className="text-caption text-texte2">Total</p>
        </div>
      </div>
      <ul className="w-full min-w-0 flex-1 divide-y divide-filet">
        {donnees.map(({ statut, couleur, libelle, valeur }) => (
          <li key={statut} className="grid grid-cols-[10px_minmax(0,1fr)_36px_42px] items-center gap-2 py-2 text-body-m">
            <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: couleur }} />
            <span className="truncate text-encre">{libelle}</span>
            <span className="text-right font-semibold tabular-nums text-encre">{valeur}</span>
            <span className="text-right text-caption tabular-nums text-texte2">{total ? Math.round((valeur / total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Classement({ proprietaires }: { proprietaires: ProprietaireStats["topProprietaires"] }) {
  if (proprietaires.length === 0) return <p className="rounded-control bg-surface p-6 text-center text-body-m text-texte2">Aucun propriétaire avec des biens pour l'instant.</p>;
  return (
    <ol className="divide-y divide-filet">
      {proprietaires.map((proprietaire, index) => (
        <li key={proprietaire.id} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 py-3">
          <span className="flex size-8 items-center justify-center rounded-full bg-baobab-100 text-caption font-bold text-baobab">{index + 1}</span>
          <span className="min-w-0">
            <span className="block truncate font-semibold text-encre">
              {proprietaire.prenom} {proprietaire.nom}
            </span>
            <span className="block tabular-nums text-body-m text-texte2">{proprietaire.telephone}</span>
          </span>
          <span className="text-right text-body-m text-texte2">
            <span className="block font-semibold tabular-nums text-encre">
              {proprietaire.totalBiens} bien{proprietaire.totalBiens > 1 ? "s" : ""}
            </span>
            {proprietaire.biensActifs} actif{proprietaire.biensActifs > 1 ? "s" : ""} · {proprietaire.totalLocataires} locataire{proprietaire.totalLocataires > 1 ? "s" : ""}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Inscriptions({ proprietaires }: { proprietaires: ProprietaireStats["recentProprietaires"] }) {
  if (proprietaires.length === 0) return <p className="rounded-control bg-surface p-6 text-center text-body-m text-texte2">Aucune inscription récente.</p>;
  return (
    <ul className="divide-y divide-filet">
      {proprietaires.map((proprietaire) => {
        const verification = verificationDe(proprietaire.statutVerification);
        return (
          <li key={proprietaire.id} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 py-3">
            <Initiales prenom={proprietaire.prenom} nom={proprietaire.nom} />
            <span className="min-w-0">
              <span className="block truncate font-semibold text-encre">
                {proprietaire.prenom} {proprietaire.nom}
              </span>
              <span className="block text-body-m text-texte2">Inscrit le {format(new Date(proprietaire.createdAt), "dd/MM/yyyy")}</span>
            </span>
            <StatusBadge tone={verification.tone} size="sm">
              {verification.label}
            </StatusBadge>
          </li>
        );
      })}
    </ul>
  );
}

export default function ProprietairesStats() {
  const { data: stats, isLoading, error } = useProprietairesStats();

  const compte = (statut: string) => stats?.byStatutVerification.find((s) => s.statut === statut)?.count ?? 0;
  const enAttente = compte("PENDING");

  const entete = (
    <EnTeteAdmin
      titre="Propriétaires"
      description="Inscriptions, vérifications d'identité et propriétaires les plus actifs."
    />
  );

  if (error) {
    return (
      <div>
        {entete}
        <CarteAdmin>
          <EmptyState titre="Statistiques indisponibles" texte="Le chargement a échoué. Rechargez la page dans quelques instants." />
        </CarteAdmin>
      </div>
    );
  }

  return (
    <div className="space-y-5 lg:space-y-6">
      {entete}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {isLoading || !stats ? (
          <SkKpiCards />
        ) : (
          <>
            <CarteResumeProprietaire
              icone={Users}
              titre="Propriétaires"
              valeur={stats.total}
              lien="/admin/utilisateurs/proprietaires"
              action="Voir les propriétaires"
              illustration="terrain"
            />
            <CarteResumeProprietaire
              icone={UserCheck}
              titre="Vérifiés"
              valeur={compte("VERIFIED")}
              lien="/admin/utilisateurs/proprietaires?statutVerification=VERIFIED"
              action="Voir les vérifiés"
              illustration="villa"
            />
            <CarteResumeProprietaire
              icone={Hourglass}
              titre="À vérifier"
              valeur={enAttente}
              lien="/admin/utilisateurs/proprietaires?statutVerification=PENDING"
              action="Voir les comptes"
              illustration="bureau"
              jaune
            />
            <CarteResumeProprietaire
              icone={UserX}
              titre="Non vérifiés"
              valeur={compte("NOT_VERIFIED")}
              lien="/admin/utilisateurs/proprietaires?statutVerification=NOT_VERIFIED"
              action="Voir les non vérifiés"
              illustration="appartement"
            />
          </>
        )}
      </div>

      {isLoading || !stats ? (
        <BlocChargement label="Chargement des statistiques" />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <CadreStatistique titre="Vérification d'identité" icone={IdCard}>
            <RepartitionVerifications statuts={stats.byStatutVerification} />
          </CadreStatistique>
          <CadreStatistique titre="Villes les plus représentées" icone={MapPin}>
            <Barres barres={stats.byVille.map(({ ville, count }) => ({ libelle: ville, valeur: count }))} vide="Aucune ville renseignée." />
          </CadreStatistique>
          <CadreStatistique titre="Les plus actifs" icone={TrendingUp}>
            <Classement proprietaires={stats.topProprietaires} />
          </CadreStatistique>
          <CadreStatistique titre="Inscriptions récentes" icone={CalendarDays}>
            <Inscriptions proprietaires={stats.recentProprietaires} />
          </CadreStatistique>
        </div>
      )}
    </div>
  );
}
