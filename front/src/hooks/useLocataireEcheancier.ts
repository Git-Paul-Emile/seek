import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getLocataireEcheancierApi,
  payerEcheancesLocataireApi,
  getLocataireHistoriqueApi,
  supprimerCompteLocataireApi,
  type PayerEcheancesLocatairePayload,
} from "@/api/locataireAuth";
import { initierPaiementLocataireApi } from "@/api/quittance";

export const useLocataireEcheancier = (enabled: boolean, refetchInterval: number | false = false) =>
  useQuery({
    queryKey: ["locataire-echeancier"],
    queryFn: getLocataireEcheancierApi,
    enabled,
    refetchInterval,
  });

export const usePayerEcheancesLocataire = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: PayerEcheancesLocatairePayload) =>
      payerEcheancesLocataireApi(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["locataire-echeancier"] });
    },
  });
};

export const useInitierPaiementMobileMoney = () =>
  useMutation({
    mutationFn: initierPaiementLocataireApi,
  });

export const useLocataireHistorique = () =>
  useQuery({
    queryKey: ["locataire-historique"],
    queryFn: getLocataireHistoriqueApi,
    staleTime: 2 * 60 * 1000,
  });

export const useSupprimerCompteLocataire = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: supprimerCompteLocataireApi,
    onSuccess: () => {
      qc.clear();
    },
  });
};
