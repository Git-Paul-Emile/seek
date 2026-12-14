import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminCreerPlanApi,
  adminGetAbonnementsApi,
  adminGetPlansApi,
  adminModifierPlanApi,
  adminSupprimerPlanApi,
  getMonAbonnementApi,
  payerPlanApi,
  type PlanAbonnementSaisie,
} from "@/api/abonnement";

const CLE_MON_ABONNEMENT = "mon-abonnement";
const CLE_PLANS_ADMIN = "admin-plans-abonnement";

export const useMonAbonnement = (refetchInterval: number | false = false) =>
  useQuery({ queryKey: [CLE_MON_ABONNEMENT], queryFn: getMonAbonnementApi, refetchInterval });

export const usePayerPlan = () => useMutation({ mutationFn: payerPlanApi });

export const useAdminPlans = () => useQuery({ queryKey: [CLE_PLANS_ADMIN], queryFn: adminGetPlansApi });

const useMutationPlans = <V, R>(mutationFn: (variables: V) => Promise<R>) => {
  const qc = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => qc.invalidateQueries({ queryKey: [CLE_PLANS_ADMIN] }) });
};

export const useAdminCreerPlan = () => useMutationPlans((saisie: PlanAbonnementSaisie) => adminCreerPlanApi(saisie));
export const useAdminModifierPlan = () =>
  useMutationPlans(({ id, saisie }: { id: string; saisie: Partial<PlanAbonnementSaisie> }) => adminModifierPlanApi(id, saisie));
export const useAdminSupprimerPlan = () => useMutationPlans((id: string) => adminSupprimerPlanApi(id));

export const useAdminAbonnements = (params: { page: number; limit: number; enCours?: boolean }) =>
  useQuery({ queryKey: ["admin-abonnements", params], queryFn: () => adminGetAbonnementsApi(params) });
