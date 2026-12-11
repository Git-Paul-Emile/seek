import { describe, expect, it } from "vitest";
import type { Echeance, StatutPaiement } from "@/api/bail";
import { retardsARegler } from "./paiementStatut";

const echeance = (id: string, mois: number, statut: StatutPaiement): Echeance => ({
  id,
  bailId: "bail-1",
  bienId: "bien-1",
  dateEcheance: new Date(Date.UTC(2026, mois, 5)).toISOString(),
  montant: 50000,
  statut,
  confirmeParProprietaire: false,
  confirmeParLocataire: false,
});

describe("loyers en retard à régler ensemble", () => {
  it("retient les retards consécutifs depuis le plus ancien, dans l'ordre des dates", () => {
    const echeancier = [echeance("nov", 10, "A_VENIR"), echeance("oct", 9, "EN_RETARD"), echeance("sept", 8, "EN_RETARD"), echeance("aout", 7, "PAYE")];
    expect(retardsARegler(echeancier).map((e) => e.id)).toEqual(["sept", "oct"]);
  });

  it("ignore un retard séparé du premier par un loyer encore à venir", () => {
    const echeancier = [echeance("sept", 8, "EN_ATTENTE"), echeance("oct", 9, "EN_RETARD")];
    expect(retardsARegler(echeancier)).toEqual([]);
  });
});
