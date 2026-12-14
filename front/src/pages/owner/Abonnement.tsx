import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useMonAbonnement, usePayerPlan } from "@/hooks/useAbonnement";
import { useSuiviRetourPaiement } from "@/hooks/useSuiviRetourPaiement";
import { useOwnerAuth } from "@/context/OwnerAuthContext";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatDateLongue } from "@/lib/dates";
import { formatFcfa } from "@/lib/fcfa";
import { messageErreurApi } from "@/lib/erreurApi";
import { cn } from "@/lib/utils";

// Mon abonnement : combien d'annonces actives le propriétaire peut avoir, et les plans pour en publier davantage.
// Une annonce compte dès qu'elle est soumise (en attente de validation ou publiée).

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

export default function Abonnement() {
  const intervalleSuivi = useSuiviRetourPaiement(
    "Paiement transmis. L'abonnement sera activé dès sa confirmation : cette page se met à jour automatiquement.",
  );
  const { data, isLoading, isError } = useMonAbonnement(intervalleSuivi);
  const payer = usePayerPlan();
  const { owner } = useOwnerAuth();

  if (isLoading) return <div className="h-64 animate-pulse rounded-card bg-surface" aria-label="Chargement de l'abonnement" />;
  if (isError || !data) return <p className="rounded-card bg-white p-6 text-body-m text-texte2">Votre abonnement n'a pas pu être chargé.</p>;

  const quota = data.quota;
  const progression = quota ? Math.min(100, Math.round((data.utilisees / quota) * 100)) : 0;
  const atteint = quota !== null && data.utilisees >= quota;
  const enCoursDePaiement = payer.isPending ? payer.variables : undefined;

  const choisir = (planId: string) =>
    payer.mutate(planId, {
      onSuccess: (resultat) => window.location.assign(resultat.checkoutUrl),
      onError: (error) => toast.error(messageErreurApi(error, "La session de paiement n'a pas pu être créée. Réessayez.")),
    });

  return (
    <div className="space-y-6 lg:space-y-8">
      <header>
        <h1 className="font-display text-h2 font-bold text-encre lg:text-h1">Mon abonnement</h1>
        <p className="mt-1 text-body-l text-texte2">Le nombre d'annonces que vous pouvez avoir en ligne en même temps.</p>
      </header>

      <section aria-labelledby="titre-quota" className="rounded-card bg-white p-5 lg:p-6">
        <h2 id="titre-quota" className="font-display text-h3 font-bold text-encre">Vos annonces actives</h2>
        {!data.abonnementsActifs || quota === null ? (
          <p className="mt-3 text-body-l text-encre">
            {pluriel(data.utilisees, "annonce")} en ligne ou en attente. Aucune limite ne s'applique pour le moment.
          </p>
        ) : (
          <>
            <p className="mt-3 text-body-l text-encre">
              <strong className="font-bold">{data.utilisees}</strong> sur {pluriel(quota, "annonce")}
              {data.abonnementEnCours
                ? `, avec l'abonnement ${data.abonnementEnCours.planNom} jusqu'au ${formatDateLongue(data.abonnementEnCours.dateFin)}.`
                : ` (offre gratuite).`}
            </p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface" role="progressbar" aria-valuemin={0} aria-valuemax={quota} aria-valuenow={data.utilisees} aria-label="Annonces actives">
              <div className={cn("h-full rounded-full", atteint ? "bg-soleil-600" : "bg-baobab")} style={{ width: `${progression}%` }} />
            </div>
            {atteint && (
              <p className="mt-3 rounded-control bg-soleil-100 p-3 text-body-m text-encre">
                Limite atteinte : pour soumettre une nouvelle annonce, choisissez un plan ci-dessous ou retirez une annonce.
              </p>
            )}
          </>
        )}
      </section>

      {data.abonnementsActifs && (
        <section aria-labelledby="titre-plans">
          <h2 id="titre-plans" className="mb-4 font-display text-h3 font-bold text-encre">Plans</h2>
          {data.plans.length === 0 ? (
            <p className="rounded-card bg-white p-5 text-body-m text-texte2">Aucun plan n'est proposé pour le moment.</p>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {data.plans.map((plan) => {
                const actuel = data.abonnementEnCours?.planNom === plan.nom;
                const chargement = enCoursDePaiement === plan.id;
                return (
                  <li key={plan.id} className={cn("flex flex-col rounded-card border-[1.5px] bg-white p-5", actuel ? "border-baobab" : "border-filet")}>
                    <div className="grid grid-cols-[1fr_auto] items-start gap-3">
                      <p className="text-title font-bold text-encre">{plan.nom}</p>
                      {actuel && <StatusBadge tone="positif">En cours</StatusBadge>}
                    </div>
                    <p className="mt-2 font-display text-price-l font-bold text-encre">{formatFcfa(plan.prix)}</p>
                    <p className="text-body-m text-texte2">pour {pluriel(plan.dureeJours, "jour")}</p>
                    <p className="mt-3 inline-flex items-center gap-2 text-body-l text-encre">
                      <Check aria-hidden className="size-4 text-baobab" />
                      Jusqu'à {pluriel(plan.quotaAnnonces, "annonce")} actives
                    </p>
                    {plan.description && <p className="mt-2 text-body-m text-texte2">{plan.description}</p>}
                    <Button
                      className="mt-5"
                      variant={actuel ? "outline" : "default"}
                      disabled={!data.paiementDisponible || !owner?.email || payer.isPending}
                      onClick={() => choisir(plan.id)}
                    >
                      {chargement && <Loader2 aria-hidden className="animate-spin" />}
                      {chargement ? "Redirection…" : actuel ? "Prolonger" : "Choisir ce plan"}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
          {!owner?.email && (
            <p className="mt-3 text-body-m text-encre">Ajoutez une adresse e-mail à votre profil pour payer et recevoir le reçu.</p>
          )}
          {!data.paiementDisponible && <p className="mt-3 text-body-m text-texte2">Le paiement en ligne n'est pas encore disponible.</p>}
          <p className="mt-3 text-caption text-texte2">
            Prolonger un plan en cours ajoute sa durée à la date de fin. Les annonces déjà en ligne restent visibles à la fin d'un abonnement.
          </p>
        </section>
      )}

      {data.historique.length > 0 && (
        <section aria-labelledby="titre-historique" className="rounded-card bg-white p-5 lg:p-6">
          <h2 id="titre-historique" className="font-display text-h3 font-bold text-encre">Historique</h2>
          <ul className="mt-3 divide-y divide-filet">
            {data.historique.map((abonnement) => (
              <li key={abonnement.id} className="grid grid-cols-[1fr_auto] gap-3 py-3 text-body-m">
                <span className="text-encre">
                  {abonnement.planNom} · du {formatDateLongue(abonnement.dateDebut)} au {formatDateLongue(abonnement.dateFin)}
                </span>
                <span className="font-semibold text-encre">{formatFcfa(abonnement.prix)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
