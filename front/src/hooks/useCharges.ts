import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  creerCategorieChargeApi,
  creerChargeApi,
  getCategoriesChargesApi,
  getChargeApi,
  getChargesApi,
  getResumeChargesApi,
  modifierCategorieChargeApi,
  modifierChargeApi,
  resilierChargeApi,
  supprimerCategorieChargeApi,
  type ChargeSaisie,
  type FiltresCharges,
} from "@/api/charge";

/** Toutes les requêtes du module partagent ce préfixe : une modification les rafraîchit ensemble. */
const CLE = "admin-charges";

export const useCharges = (filtres: FiltresCharges) =>
  useQuery({ queryKey: [CLE, "liste", filtres], queryFn: () => getChargesApi(filtres) });

export const useResumeCharges = () => useQuery({ queryKey: [CLE, "resume"], queryFn: getResumeChargesApi, staleTime: 60 * 1000 });

export const useCharge = (id: string | null) =>
  useQuery({ queryKey: [CLE, "detail", id], queryFn: () => getChargeApi(id!), enabled: Boolean(id) });

export const useCategoriesCharges = () => useQuery({ queryKey: [CLE, "categories"], queryFn: getCategoriesChargesApi });

const useMutationCharges = <V, R>(mutationFn: (variables: V) => Promise<R>) => {
  const qc = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => qc.invalidateQueries({ queryKey: [CLE] }) });
};

export const useCreerCharge = () => useMutationCharges((saisie: ChargeSaisie) => creerChargeApi(saisie));
export const useModifierCharge = () =>
  useMutationCharges(({ id, saisie }: { id: string; saisie: ChargeSaisie }) => modifierChargeApi(id, saisie));
export const useResilierCharge = () =>
  useMutationCharges(({ id, dateFin }: { id: string; dateFin: string }) => resilierChargeApi(id, dateFin));

export const useCreerCategorieCharge = () => useMutationCharges((saisie: { nom: string; ordre?: number }) => creerCategorieChargeApi(saisie));
export const useModifierCategorieCharge = () =>
  useMutationCharges(({ id, saisie }: { id: string; saisie: { nom: string; ordre?: number } }) => modifierCategorieChargeApi(id, saisie));
export const useSupprimerCategorieCharge = () => useMutationCharges((id: string) => supprimerCategorieChargeApi(id));
