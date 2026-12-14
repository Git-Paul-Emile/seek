import type { LucideIcon } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import * as Popover from "@radix-ui/react-popover";
import {
  ArrowRight,
  BarChart3,
  Bell,
  Building2,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  FileSearch,
  Flag,
  Hourglass,
  IdCard,
  MapPin,
  MessageCircle,
  MessageSquare,
  Users,
} from "lucide-react";
import type { AdminNotifItem, AdminNotifType } from "@/api/notificationInApp";
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { SkChartBlock, SkKpiCards } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EnTeteAdmin } from "@/components/admin/table/Tableau";
import { IndicateursCharges } from "@/components/admin/charges/IndicateursCharges";
import { STATUT_ANNONCE } from "@/components/admin/annonces/useModerationAnnonces";
import { PropertyIllustration } from "@/components/brand/PropertyIllustration";
import { useAdminStats } from "@/hooks/useStats";
import { useAdminNotifications } from "@/hooks/useNotificationInApp";
import { formatIlYA } from "@/lib/dates";
import type { StatutAnnonce } from "@/api/bien";
import { LIBELLE_USAGE } from "@/lib/usage";

interface Barre {
  libelle: string;
  valeur: number;
}

const STATUTS_GRAPHIQUE: { statut: StatutAnnonce; couleur: string }[] = [
  { statut: "EN_ATTENTE", couleur: "#FFC233" },
  { statut: "PUBLIE", couleur: "#0A5C43" },
  { statut: "REJETE", couleur: "#82DDBA" },
  { statut: "ANNULE", couleur: "#13815D" },
  { statut: "BROUILLON", couleur: "#DCE4E0" },
];

const ICONE_NOTIFICATION: Record<AdminNotifType, LucideIcon> = {
  ANNONCE_EN_ATTENTE: FileSearch,
  VERIFICATION_EN_ATTENTE: IdCard,
  SIGNALEMENT_ACTIF: Flag,
  TEMOIGNAGE_EN_ATTENTE: MessageSquare,
  FEEDBACK_NON_LU: MessageCircle,
};

function MenuNotifications({ items, unreadCount, isLoading }: { items: AdminNotifItem[]; unreadCount: number; isLoading: boolean }) {
  const [open, setOpen] = useState(false);
  const [toutAfficher, setToutAfficher] = useState(false);

  return (
    <Popover.Root open={open} onOpenChange={(nextOpen) => {
      setOpen(nextOpen);
      if (!nextOpen) setToutAfficher(false);
    }}>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={unreadCount ? `Notifications, ${unreadCount} en attente` : "Notifications"}
          className="relative flex size-10 items-center justify-center rounded-full border border-filet bg-white text-encre hover:bg-surface"
        >
          <Bell aria-hidden className="size-5" strokeWidth={1.8} />
          {unreadCount > 0 && <span aria-hidden className="absolute right-1.5 top-1.5 size-2.5 rounded-full bg-[#EF4444] ring-2 ring-white" />}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="end"
          sideOffset={8}
          aria-labelledby="admin-notifications-title"
          className={`z-[100] flex w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-[18px] border border-filet bg-white shadow-[0_12px_40px_rgba(12,31,24,0.16)] ${toutAfficher ? "max-h-[min(82vh,680px)]" : "max-h-[min(60vh,420px)]"}`}
        >
          <div className="flex items-center justify-between gap-3 border-b border-filet px-4 py-3">
            <h2 id="admin-notifications-title" className="font-display text-title font-bold text-encre">Notifications</h2>
            {unreadCount > 0 && <span className="rounded-full bg-soleil-100 px-2.5 py-1 text-caption font-semibold text-encre">{unreadCount} à traiter</span>}
          </div>
          <div className={`hide-scrollbar min-h-0 flex-1 overflow-y-auto ${toutAfficher ? "min-h-[45vh]" : "max-h-[min(60vh,420px)]"}`}>
            {isLoading ? (
              <p className="px-4 py-6 text-center text-body-m text-texte2">Chargement des notifications…</p>
            ) : items.length === 0 ? (
              <p className="px-4 py-6 text-center text-body-m text-texte2">Aucune notification en attente.</p>
            ) : (
              <ul className="divide-y divide-filet">
                {items.map((item) => {
                  const Icon = ICONE_NOTIFICATION[item.type] ?? Bell;
                  return (
                    <li key={item.id}>
                      <Link to={item.lien} className="grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 transition-colors hover:bg-surface">
                        <span aria-hidden className="flex size-9 items-center justify-center rounded-lg bg-baobab-100 text-baobab">
                          <Icon className="size-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-body-m font-semibold text-encre">{item.titre}</span>
                          <span className="mt-0.5 block line-clamp-2 text-caption text-texte2">{item.message}</span>
                        </span>
                        <span className="flex items-center gap-1.5">
                          <span className="font-display text-title font-bold tabular-nums text-encre">{item.count}</span>
                          <ChevronRight aria-hidden className="size-4 text-texte2" />
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-filet p-3">
            {toutAfficher ? (
              <>
                <Popover.Close asChild>
                  <Link to="/admin/notifications" className="rounded-control px-3 py-2 text-body-s font-semibold text-baobab hover:bg-baobab-100">
                    Ouvrir la page complète
                  </Link>
                </Popover.Close>
                <button type="button" onClick={() => setToutAfficher(false)} className="rounded-control px-3 py-2 text-body-s font-semibold text-texte2 hover:bg-surface">
                  Réduire
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setToutAfficher(true)} className="w-full rounded-control px-3 py-2 text-center text-body-m font-semibold text-baobab hover:bg-baobab-100">
                Voir toutes les notifications
              </button>
            )}
          </div>
          <Popover.Arrow className="fill-white" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function CarteResume({
  icone: Icon,
  titre,
  valeur,
  lien,
  action,
  illustration,
}: {
  icone: LucideIcon;
  titre: string;
  valeur: number;
  lien: string;
  action: string;
  illustration: "appartement" | "villa" | "bureau" | "terrain";
}) {
  return (
    <Link to={lien} className="group relative block min-h-[142px] overflow-hidden rounded-[18px] border border-filet bg-white p-4 shadow-[0_3px_14px_rgba(12,31,24,0.05)] transition-shadow hover:shadow-[0_6px_20px_rgba(12,31,24,0.1)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-baobab sm:p-5" aria-label={`${titre} : ${valeur}. ${action}`}>
      <div aria-hidden className="pointer-events-none absolute -bottom-9 -right-6 size-32 rounded-tl-full bg-baobab-100/75" />
      <div aria-hidden className="pointer-events-none absolute bottom-0 right-0 h-[88px] w-28 opacity-50">
        <PropertyIllustration kind={illustration} fit="contain" />
      </div>
      <div className="relative z-10 flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-baobab-100 text-baobab">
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

function RepartitionStatuts({ comptes }: { comptes: Map<StatutAnnonce, number> }) {
  const elements = STATUTS_GRAPHIQUE.map(({ statut, couleur }) => ({
    statut,
    couleur,
    label: STATUT_ANNONCE[statut].label,
    valeur: comptes.get(statut) ?? 0,
  }));
  const total = elements.reduce((somme, element) => somme + element.valeur, 0);

  return (
    <CadreStatistique titre="Annonces par statut" icone={BarChart3}>
      <div className="flex flex-col items-center gap-5 sm:flex-row sm:gap-6">
        <div
          className="relative flex size-36 shrink-0 items-center justify-center rounded-full"
          style={{ backgroundColor: total ? "transparent" : "#E3EFE9" }}
          role="img"
          aria-label={`Répartition de ${total} annonces par statut`}
        >
          <div className="absolute inset-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={elements} dataKey="valeur" nameKey="label" cx="50%" cy="50%" innerRadius={48} outerRadius={70} paddingAngle={0} stroke="none">
                  {elements.map(({ statut, couleur }) => <Cell key={statut} fill={couleur} />)}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div aria-hidden className="absolute inset-[22px] rounded-full bg-white" />
          <div className="relative z-10 text-center">
            <p className="font-display text-h2 font-bold leading-8 text-encre">{total}</p>
            <p className="text-caption text-texte2">Total</p>
          </div>
        </div>
        <ul className="w-full min-w-0 flex-1 divide-y divide-filet">
          {elements.map(({ statut, couleur, label, valeur }) => (
            <li key={statut} className="grid grid-cols-[10px_minmax(0,1fr)_36px_42px] items-center gap-2 py-2 text-body-m">
              <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: couleur }} />
              <span className="truncate text-encre">{label}</span>
              <span className="text-right font-semibold tabular-nums text-encre">{valeur}</span>
              <span className="text-right text-caption tabular-nums text-texte2">{total ? Math.round((valeur / total) * 100) : 0}%</span>
            </li>
          ))}
        </ul>
      </div>
    </CadreStatistique>
  );
}

function BarresHorizontales({
  titre,
  icone,
  barres,
  vide,
}: {
  titre: string;
  icone: LucideIcon;
  barres: Barre[];
  vide: string;
}) {
  const total = barres.reduce((somme, barre) => somme + barre.valeur, 0);
  return (
    <CadreStatistique titre={titre} icone={icone}>
      {barres.length === 0 || total === 0 ? (
        <p className="rounded-xl bg-surface px-4 py-5 text-body-m text-texte2">{vide}</p>
      ) : (
        <ul className="space-y-3">
          {barres.map(({ libelle, valeur }) => {
            const pourcentage = Math.round((valeur / total) * 100);
            return (
              <li key={libelle} className="grid grid-cols-[minmax(96px,32%)_minmax(48px,1fr)_30px_38px] items-center gap-2 text-body-m sm:gap-3">
                <span className="truncate text-encre">{libelle}</span>
                <div className="h-5 min-w-0" aria-hidden>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={[{ libelle, valeur }]} layout="vertical" margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
                      <XAxis type="number" dataKey="valeur" domain={[0, total]} hide />
                      <YAxis type="category" dataKey="libelle" hide />
                      <Bar dataKey="valeur" barSize={10} background={{ fill: "#F3F7F5" }} fill="#0A5C43" radius={6} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <span className="text-right font-semibold tabular-nums text-encre">{valeur}</span>
                <span className="text-right text-caption tabular-nums text-texte2">{pourcentage}%</span>
              </li>
            );
          })}
        </ul>
      )}
    </CadreStatistique>
  );
}

function FileModération({ annonces }: { annonces: NonNullable<ReturnType<typeof useAdminStats>["data"]>["recentEnAttente"] }) {
  return (
    <section className="rounded-[18px] border border-filet bg-white p-4 shadow-[0_3px_14px_rgba(12,31,24,0.05)] sm:p-5" aria-labelledby="titre-file-admin">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 id="titre-file-admin" className="font-display text-title font-bold text-encre sm:text-h3">
          Dernières annonces en attente
        </h2>
        <Link to="/admin/annonces" className="inline-flex shrink-0 items-center gap-1 text-body-m font-semibold text-baobab hover:underline">
          Tout voir <ArrowRight aria-hidden className="size-4" />
        </Link>
      </div>

      {annonces.length === 0 ? (
        <div className="flex min-h-[96px] items-center justify-center rounded-xl bg-gradient-to-r from-surface via-[#EFF8F4] to-baobab-100/60 px-4 py-5 text-center">
          <div>
            <p className="font-display text-title font-semibold text-encre">Aucune annonce en attente</p>
            <p className="text-body-m text-texte2">La file de modération est à jour.</p>
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-filet">
          {annonces.map((annonce) => (
            <li key={annonce.id}>
              <Link to={`/admin/annonces/${annonce.id}`} className="grid min-h-14 grid-cols-[1fr_auto] items-center gap-4 py-3 hover:bg-surface/60">
                <div className="min-w-0">
                  <p className="truncate text-title font-semibold text-encre">{annonce.titre || "Sans titre"}</p>
                  <p className="truncate text-body-m text-texte2">
                    {[annonce.proprietaire ? `${annonce.proprietaire.prenom ?? ""} ${annonce.proprietaire.nom ?? ""}`.trim() : null, annonce.ville, formatIlYA(annonce.createdAt)]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <StatusBadge tone="attente" size="sm">En attente</StatusBadge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function AdminDashboard() {
  const { data: stats, isLoading, isError } = useAdminStats();
  const { data: notifications } = useAdminNotifications();

  if (isLoading) {
    return (
      <div className="space-y-5 lg:space-y-6">
        <EnTeteAdmin titre="Tableau de bord" description="Modération et activité de la plateforme." />
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4"><SkKpiCards /></div>
        <SkChartBlock />
        <div className="grid gap-4 lg:grid-cols-2"><SkChartBlock /><SkChartBlock /></div>
      </div>
    );
  }

  if (!stats || isError) {
    return (
      <div className="space-y-5">
        <EnTeteAdmin titre="Tableau de bord" description="Modération et activité de la plateforme." />
        <p role="alert" className="rounded-[18px] border border-filet bg-white p-5 text-body-m text-texte2">
          Les statistiques ne sont pas disponibles pour le moment. Rechargez la page pour réessayer.
        </p>
      </div>
    );
  }

  const compte = (statut: StatutAnnonce) => stats.annoncesByStatut.find((element) => element.statut === statut)?.count ?? 0;
  const comptesParStatut = new Map<StatutAnnonce, number>(STATUTS_GRAPHIQUE.map(({ statut }) => [statut, compte(statut)]));
  const nbNonLues = notifications?.unreadCount ?? 0;

  return (
    <div className="space-y-5 lg:space-y-6">
      <EnTeteAdmin
        titre="Tableau de bord"
        description="Modération et activité de la plateforme."
        actions={
          <div className="flex items-center gap-2">
            <Link
              to="/admin/annonces"
              className="inline-flex h-10 items-center gap-2 rounded-control bg-soleil px-4 text-body-m font-semibold text-encre transition-colors hover:bg-soleil-600"
            >
              <span className="hidden sm:inline">Gérer les annonces</span>
              <span className="sm:hidden">Annonces</span>
            </Link>
            <MenuNotifications items={notifications?.items ?? []} unreadCount={nbNonLues} isLoading={!notifications} />
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <CarteResume
          icone={Hourglass}
          titre="Annonces à modérer"
          valeur={compte("EN_ATTENTE")}
          lien="/admin/annonces?statut=EN_ATTENTE"
          action="Ouvrir la file"
          illustration="bureau"
        />
        <CarteResume
          icone={CheckCircle2}
          titre="Annonces publiées"
          valeur={compte("PUBLIE")}
          lien="/admin/annonces?statut=PUBLIE"
          action="Voir les annonces"
          illustration="villa"
        />
        <CarteResume
          icone={Building2}
          titre="Biens enregistrés"
          valeur={stats.totalBiens}
          lien="/admin/annonces?statut=TOUS"
          action="Voir les biens"
          illustration="appartement"
        />
        <CarteResume
          icone={Users}
          titre="Propriétaires"
          valeur={stats.totalProprietaires}
          lien="/admin/utilisateurs/proprietaires"
          action="Voir les propriétaires"
          illustration="terrain"
        />
      </div>

      <FileModération annonces={stats.recentEnAttente} />

      <IndicateursCharges />

      <div className="grid gap-4 lg:grid-cols-2">
        <RepartitionStatuts comptes={comptesParStatut} />
        <BarresHorizontales
          titre="Publiées par type de logement"
          icone={Building2}
          barres={stats.annoncesByTypeLogement.map(({ nom, count }) => ({ libelle: nom, valeur: count }))}
          vide="Aucune annonce publiée."
        />
        <BarresHorizontales
          titre="Publiées par usage"
          icone={CreditCard}
          barres={stats.annoncesByUsage.map(({ usage, count }) => ({ libelle: LIBELLE_USAGE[usage], valeur: count }))}
          vide="Aucune annonce publiée."
        />
        <BarresHorizontales
          titre="Villes les plus représentées"
          icone={MapPin}
          barres={stats.topVilles.map(({ ville, count }) => ({ libelle: ville, valeur: count }))}
          vide="Aucune ville renseignée."
        />
      </div>
    </div>
  );
}
