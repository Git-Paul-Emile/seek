import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  fetchPays,
  fetchRegions,
  fetchVilles,
  fetchVillesByRegion,
  fetchQuartiersByVille,
  fetchAllPaysAdmin,
  fetchAllRegionsAdmin,
  fetchAllVillesAdmin,
  fetchAllQuartiersAdmin,
  createPaysApi,
  createRegionApi,
  updatePaysApi,
  updateRegionApi,
  deletePaysApi,
  deleteRegionApi,
  createVilleApi,
  updateVilleApi,
  deleteVilleApi,
  createQuartierApi,
  updateQuartierApi,
  deleteQuartierApi,
} from "@/api/geo";

// ─── Public ───────────────────────────────────────────────────────────────────

export const usePays = () =>
  useQuery({ queryKey: ["pays"], queryFn: fetchPays, staleTime: 10 * 60 * 1000 });

export const useRegions = (paysId: string | null) =>
  useQuery({
    queryKey: ["regions", paysId],
    queryFn: () => fetchRegions(paysId!),
    enabled: !!paysId,
    staleTime: 10 * 60 * 1000,
  });

export const useVilles = (paysId: string | null) =>
  useQuery({
    queryKey: ["villes", paysId],
    queryFn: () => fetchVilles(paysId!),
    enabled: !!paysId,
    staleTime: 10 * 60 * 1000,
  });

export const useVillesByRegion = (regionId: string | null) =>
  useQuery({
    queryKey: ["villes-region", regionId],
    queryFn: () => fetchVillesByRegion(regionId!),
    enabled: !!regionId,
    staleTime: 10 * 60 * 1000,
  });

export const useQuartiers = (villeId: string | null) =>
  useQuery({
    queryKey: ["quartiers", villeId],
    queryFn: () => fetchQuartiersByVille(villeId!),
    enabled: !!villeId,
    staleTime: 10 * 60 * 1000,
  });

// ─── Admin - Pays ─────────────────────────────────────────────────────────────

export const useAllPaysAdmin = () =>
  useQuery({ queryKey: ["admin", "pays"], queryFn: fetchAllPaysAdmin });

export const useAllRegionsAdmin = (paysId?: string) =>
  useQuery({
    queryKey: ["admin", "regions", paysId ?? "all"],
    queryFn: () => fetchAllRegionsAdmin(paysId),
  });

export const useCreateRegion = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createRegionApi,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "regions"] });
      qc.invalidateQueries({ queryKey: ["regions"] });
      qc.invalidateQueries({ queryKey: ["admin", "villes"] });
      qc.invalidateQueries({ queryKey: ["villes-region"] });
      qc.invalidateQueries({ queryKey: ["admin", "pays"] });
      qc.invalidateQueries({ queryKey: ["lieux-publics"] });
    },
  });
};

export const useUpdateRegion = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: { nom?: string; paysId?: string } }) => updateRegionApi(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "regions"] });
      qc.invalidateQueries({ queryKey: ["regions"] });
      qc.invalidateQueries({ queryKey: ["admin", "villes"] });
      qc.invalidateQueries({ queryKey: ["villes-region"] });
      qc.invalidateQueries({ queryKey: ["lieux-publics"] });
    },
  });
};

export const useDeleteRegion = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: deleteRegionApi,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "regions"] });
      qc.invalidateQueries({ queryKey: ["regions"] });
      qc.invalidateQueries({ queryKey: ["admin", "pays"] });
      qc.invalidateQueries({ queryKey: ["admin", "villes"] });
      qc.invalidateQueries({ queryKey: ["villes-region"] });
      qc.invalidateQueries({ queryKey: ["lieux-publics"] });
    },
  });
};

export const useCreatePays = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createPaysApi,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "pays"] });
      qc.invalidateQueries({ queryKey: ["pays"] });
    },
  });
};

export const useUpdatePays = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: { nom?: string; code?: string } }) =>
      updatePaysApi(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "pays"] });
      qc.invalidateQueries({ queryKey: ["pays"] });
    },
  });
};

export const useDeletePays = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: deletePaysApi,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "pays"] });
      qc.invalidateQueries({ queryKey: ["pays"] });
    },
  });
};

// ─── Admin - Villes ───────────────────────────────────────────────────────────

export const useAllVillesAdmin = (paysId?: string, regionId?: string) =>
  useQuery({
    queryKey: ["admin", "villes", paysId ?? "all", regionId ?? "all"],
    queryFn: () => fetchAllVillesAdmin(paysId, regionId),
  });

export const useCreateVille = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createVilleApi,
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["admin", "villes"] });
      qc.invalidateQueries({ queryKey: ["villes-region", vars.regionId] });
      qc.invalidateQueries({ queryKey: ["lieux-publics"] });
    },
  });
};

export const useUpdateVille = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: { nom?: string; paysId?: string; regionId?: string } }) =>
      updateVilleApi(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "villes"] });
      qc.invalidateQueries({ queryKey: ["villes"] });
      qc.invalidateQueries({ queryKey: ["villes-region"] });
      qc.invalidateQueries({ queryKey: ["lieux-publics"] });
    },
  });
};

export const useDeleteVille = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: deleteVilleApi,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "villes"] });
      qc.invalidateQueries({ queryKey: ["villes"] });
      qc.invalidateQueries({ queryKey: ["villes-region"] });
      qc.invalidateQueries({ queryKey: ["lieux-publics"] });
    },
  });
};

// ─── Admin - Quartiers ────────────────────────────────────────────────────────

export const useAllQuartiersAdmin = (villeId?: string) =>
  useQuery({
    queryKey: ["admin", "quartiers", villeId ?? "all"],
    queryFn: () => fetchAllQuartiersAdmin(villeId),
  });

export const useCreateQuartier = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createQuartierApi,
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["admin", "quartiers"] });
      qc.invalidateQueries({ queryKey: ["quartiers", vars.villeId] });
      qc.invalidateQueries({ queryKey: ["lieux-publics"] });
    },
  });
};

export const useUpdateQuartier = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: { nom?: string; villeId?: string; latitude?: number | null; longitude?: number | null };
    }) => updateQuartierApi(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "quartiers"] });
      qc.invalidateQueries({ queryKey: ["quartiers"] });
      qc.invalidateQueries({ queryKey: ["lieux-publics"] });
    },
  });
};

export const useDeleteQuartier = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: deleteQuartierApi,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "quartiers"] });
      qc.invalidateQueries({ queryKey: ["quartiers"] });
      qc.invalidateQueries({ queryKey: ["lieux-publics"] });
    },
  });
};
