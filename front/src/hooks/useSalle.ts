import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  enregistrerDisponibiliteSalleApi,
  enregistrerTarifsSalleApi,
  getGestionSalleApi,
  getSalleApi,
  type DisponibiliteSalle,
  type TarifSalleSaisie,
} from "@/api/salle";

const CLE_SALLE = "salle";
const CLE_GESTION = "salle-gestion";

export const useSalle = (bienId: string, enabled = true) =>
  useQuery({
    queryKey: [CLE_SALLE, bienId],
    queryFn: () => getSalleApi(bienId),
    enabled: enabled && Boolean(bienId),
  });

export const useGestionSalle = (bienId: string, enabled = true) =>
  useQuery({
    queryKey: [CLE_GESTION, bienId],
    queryFn: () => getGestionSalleApi(bienId),
    enabled: enabled && Boolean(bienId),
  });

/** Une action du propriétaire change sa gestion, la fiche publique et le bien (prix « à partir de », date « Disponible le »). */
const useMutationGestion = <V, R>(bienId: string, mutationFn: (variables: V) => Promise<R>) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [CLE_GESTION, bienId] });
      qc.invalidateQueries({ queryKey: [CLE_SALLE, bienId] });
      qc.invalidateQueries({ queryKey: ["biens", bienId] });
    },
  });
};

export const useEnregistrerTarifsSalle = (bienId: string) =>
  useMutationGestion(bienId, (tarifs: TarifSalleSaisie[]) => enregistrerTarifsSalleApi(bienId, tarifs));

export const useEnregistrerDisponibiliteSalle = (bienId: string) =>
  useMutationGestion(bienId, (disponibilite: DisponibiliteSalle) => enregistrerDisponibiliteSalleApi(bienId, disponibilite));
