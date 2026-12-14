import type { UsageBien } from "../generated/prisma/enums.js";

/** Les trois usages d'un bien, dans l'ordre où ils sont proposés au propriétaire. */
export const USAGES_BIEN = ["HABITATION", "EVENEMENTIEL", "VENTE"] as const satisfies readonly UsageBien[];

/** Libellé court d'un usage, pour les messages et les notifications. */
export const LIBELLES_USAGE: Record<UsageBien, string> = {
  HABITATION: "la location pour habitation",
  EVENEMENTIEL: "la location d'un espace événementiel",
  VENTE: "la vente",
};

/** Seule une location pour habitation donne lieu à un bail, un échéancier de loyers et des quittances. */
export const usageAvecBail = (usage: UsageBien | null | undefined): boolean => usage === "HABITATION";
