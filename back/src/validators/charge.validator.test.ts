import { describe, expect, it } from "vitest";
import { chargeSchema } from "./charge.validator.js";

const BASE = {
  nom: "Hébergement backend",
  categorieId: "7f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b",
  fournisseur: "Render",
  montant: 15_000,
  periodicite: "MOIS",
  dateDebut: "2026-01-01",
  prochaineEcheance: "2027-01-01",
};

describe("chargeSchema", () => {
  it("exige une prochaine échéance pour une charge récurrente", () => {
    expect(chargeSchema.safeParse({ ...BASE, prochaineEcheance: null }).success).toBe(false);
  });

  it("efface l'échéance d'une dépense ponctuelle", () => {
    const resultat = chargeSchema.parse({ ...BASE, periodicite: "PONCTUELLE" });
    expect(resultat.prochaineEcheance).toBeNull();
  });

  it("exige une date de fin pour une charge résiliée, et l'efface sinon", () => {
    expect(chargeSchema.safeParse({ ...BASE, statut: "RESILIE" }).success).toBe(false);
    expect(chargeSchema.parse({ ...BASE, statut: "ACTIF", dateFin: "2027-02-01" }).dateFin).toBeNull();
  });

  it("refuse un montant décimal et une échéance avant le début", () => {
    expect(chargeSchema.safeParse({ ...BASE, montant: 15_000.5 }).success).toBe(false);
    expect(chargeSchema.safeParse({ ...BASE, prochaineEcheance: "2025-12-31" }).success).toBe(false);
  });
});
