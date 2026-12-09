import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";

/** Le webhook de confirmation arrive en général quelques secondes après le retour de la page de paiement. */
const DUREE_SUIVI_MS = 2 * 60 * 1000;
const INTERVALLE_RAFRAICHISSEMENT_MS = 5_000;
const PARAMETRE_RETOUR = "paiement";

/**
 * Détecte le retour depuis la page de paiement (paramètre ?paiement=), informe l'utilisateur
 * et renvoie l'intervalle de rafraîchissement à passer à TanStack Query pendant le suivi.
 * La redirection ne prouve pas le paiement : seul le serveur, après vérification, change le statut.
 */
export const useSuiviRetourPaiement = (message: string): number | false => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [suiviActif, setSuiviActif] = useState(false);

  useEffect(() => {
    if (!searchParams.has(PARAMETRE_RETOUR)) return;
    toast.info(message);
    setSuiviActif(true);
    const nettoye = new URLSearchParams(searchParams);
    nettoye.delete(PARAMETRE_RETOUR);
    setSearchParams(nettoye, { replace: true });
  }, [message, searchParams, setSearchParams]);

  useEffect(() => {
    if (!suiviActif) return;
    const minuterie = window.setTimeout(() => setSuiviActif(false), DUREE_SUIVI_MS);
    return () => window.clearTimeout(minuterie);
  }, [suiviActif]);

  return suiviActif ? INTERVALLE_RAFRAICHISSEMENT_MS : false;
};
