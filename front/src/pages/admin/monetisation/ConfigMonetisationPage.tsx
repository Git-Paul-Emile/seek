import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useConfigMonetisation, useUpdateConfigMonetisation } from "@/hooks/useMonetisation";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/Switch";
import { BlocChargement, EnTeteAdmin } from "@/components/admin/table/Tableau";
import { messageErreurApi } from "@/lib/erreurApi";

// Modules de revenus (Finances · Monétisation) : mises en avant et abonnements propriétaires.
// Un interrupteur par module, une phrase qui dit ce qu'il change, puis l'enregistrement.

export default function ConfigMonetisationPage() {
  const { data: config, isLoading } = useConfigMonetisation();
  const updateConfig = useUpdateConfigMonetisation();
  const [miseEnAvantActive, setMiseEnAvantActive] = useState(false);
  const [abonnementsActifs, setAbonnementsActifs] = useState(false);
  const [quotaGratuit, setQuotaGratuit] = useState("3");
  const [versementsAutomatiques, setVersementsAutomatiques] = useState(false);

  useEffect(() => {
    if (!config) return;
    setMiseEnAvantActive(config.miseEnAvantActive);
    setAbonnementsActifs(config.abonnementsActifs);
    setQuotaGratuit(String(config.quotaAnnoncesGratuites));
    setVersementsAutomatiques(config.versementsAutomatiques);
  }, [config]);

  const quota = Number(quotaGratuit);
  const quotaValide = quotaGratuit !== "" && Number.isInteger(quota) && quota >= 0 && quota <= 1000;

  const enregistrer = () =>
    updateConfig.mutate(
      { miseEnAvantActive, abonnementsActifs, quotaAnnoncesGratuites: quota, versementsAutomatiques },
      {
        onSuccess: () => toast.success("Configuration enregistrée"),
        onError: (error) => toast.error(messageErreurApi(error, "La configuration n'a pas pu être enregistrée. Réessayez.")),
      },
    );

  return (
    <div className="max-w-2xl">
      <EnTeteAdmin titre="Monétisation" description="Activez les modules de revenus proposés aux propriétaires." />

      {isLoading ? (
        <BlocChargement label="Chargement de la configuration" />
      ) : (
        <section aria-labelledby="titre-modules" className="rounded-card border border-filet bg-white p-6">
          <h2 id="titre-modules" className="font-display text-h3 font-bold text-encre">
            Modules
          </h2>
          <div className="mt-4 border-t border-filet pt-4">
            <Switch label="Mises en avant payantes" checked={miseEnAvantActive} onChange={setMiseEnAvantActive} className="font-semibold" />
            <p className="text-body-m text-texte2">
              Activé, les propriétaires peuvent payer une formule pour placer leur annonce en tête des résultats. Désactivé, aucune
              nouvelle mise en avant ne peut être achetée ; celles déjà payées continuent jusqu'à leur date de fin.
            </p>
          </div>
          <div className="mt-6 border-t border-filet pt-4">
            <Switch label="Abonnements propriétaires" checked={abonnementsActifs} onChange={setAbonnementsActifs} className="font-semibold" />
            <p className="text-body-m text-texte2">
              Activé, chaque propriétaire peut avoir un nombre limité d'annonces actives (en attente ou publiées) ; un abonnement
              payant relève cette limite. Désactivé, aucune limite et aucun abonnement à vendre. Les annonces déjà en ligne ne sont
              jamais retirées.
            </p>
            <div className="mt-4 max-w-xs">
              <FormField
                label="Annonces actives sans abonnement"
                help="0 : un abonnement est nécessaire pour publier."
                error={quotaValide ? undefined : "Un nombre entier entre 0 et 1 000."}
              >
                <Input inputMode="numeric" value={quotaGratuit} onChange={(e) => setQuotaGratuit(e.target.value.replace(/\D/g, "").slice(0, 4))} />
              </FormField>
            </div>
            <p className="mt-3 text-body-m">
              <Link to="/admin/monetisation/plans" className="font-semibold text-baobab hover:underline">Gérer les plans d'abonnement</Link>
              {" · "}
              <Link to="/admin/monetisation/abonnements" className="font-semibold text-baobab hover:underline">Voir les abonnements</Link>
            </p>
          </div>
          <div className="mt-6 border-t border-filet pt-4">
            <Switch label="Versements automatiques des loyers" checked={versementsAutomatiques} onChange={setVersementsAutomatiques} className="font-semibold" />
            <p className="text-body-m text-texte2">
              Activé, chaque loyer payé en ligne est envoyé au propriétaire sur son numéro Mobile Money vérifié, frais d'envoi payés
              par Seek. Désactivé, les loyers encaissés restent « à verser » et partent dès la réactivation. N'activez qu'une fois
              les versements ouverts sur le compte SASPay.
            </p>
            <p className="mt-3 text-body-m">
              <Link to="/admin/versements" className="font-semibold text-baobab hover:underline">Suivre les versements</Link>
            </p>
          </div>
          <div className="mt-6 grid sm:justify-end">
            <Button onClick={enregistrer} disabled={updateConfig.isPending || !quotaValide}>
              {updateConfig.isPending && <Loader2 aria-hidden className="animate-spin" />}
              Enregistrer
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
