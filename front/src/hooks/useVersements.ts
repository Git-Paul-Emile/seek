import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminGetResumeVersementsApi,
  adminGetVersementsApi,
  adminRelancerVersementApi,
  confirmerCodeVersementApi,
  demanderCodeVersementApi,
  getMesVersementsApi,
  getMonCompteVersementApi,
  getReseauxApi,
  type StatutVersement,
} from "@/api/versement";

const CLE_PROPRIETAIRE = "versements-proprietaire";
const CLE_ADMIN = "versements-admin";

export const useReseauxMobileMoney = () =>
  useQuery({ queryKey: [CLE_PROPRIETAIRE, "reseaux"], queryFn: getReseauxApi, staleTime: 60 * 60 * 1000 });

export const useMonCompteVersement = () => useQuery({ queryKey: [CLE_PROPRIETAIRE, "compte"], queryFn: getMonCompteVersementApi });

export const useMesVersements = (page: number) =>
  useQuery({ queryKey: [CLE_PROPRIETAIRE, "liste", page], queryFn: () => getMesVersementsApi(page) });

export const useDemanderCodeVersement = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: demanderCodeVersementApi,
    onSuccess: () => qc.invalidateQueries({ queryKey: [CLE_PROPRIETAIRE, "compte"] }),
  });
};

export const useConfirmerCodeVersement = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: confirmerCodeVersementApi,
    onSuccess: () => qc.invalidateQueries({ queryKey: [CLE_PROPRIETAIRE] }),
  });
};

export const useVersementsAdmin = (statut: StatutVersement | undefined, page: number) =>
  useQuery({ queryKey: [CLE_ADMIN, "liste", statut, page], queryFn: () => adminGetVersementsApi({ statut, page }) });

export const useResumeVersementsAdmin = () => useQuery({ queryKey: [CLE_ADMIN, "resume"], queryFn: adminGetResumeVersementsApi });

export const useRelancerVersement = () => {
  const qc = useQueryClient();
  return useMutation({ mutationFn: adminRelancerVersementApi, onSuccess: () => qc.invalidateQueries({ queryKey: [CLE_ADMIN] }) });
};
