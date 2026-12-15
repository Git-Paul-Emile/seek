import { describe, expect, it } from "vitest";
import { champsQuittance, periodeQuittance } from "./generateQuittance";

describe("periodeQuittance", () => {
  it("couvre un mois pour un loyer mensuel", () => {
    expect(periodeQuittance("2026-12-01T00:00:00", "mensuel")).toEqual({ debut: "01/12/2026", fin: "31/12/2026", libelle: "décembre 2026" });
  });

  it("couvre trois mois pour un loyer trimestriel", () => {
    expect(periodeQuittance("2026-12-01T00:00:00", "trimestriel")).toEqual({
      debut: "01/12/2026",
      fin: "28/02/2027",
      libelle: "décembre 2026 à février 2027",
    });
  });
});

describe("champsQuittance", () => {
  it("remplit le montant en chiffres et en lettres et l'adresse complète", () => {
    const champs = champsQuittance({
      numero: "QT-1",
      dateGeneration: "15/12/2026",
      dateEcheance: "2026-12-01T00:00:00",
      datePaiement: "2026-12-03T10:00:00",
      montantLoyer: 250_000,
      statut: "PAYE",
      bienAdresse: "Rue 10, Sacré-Cœur 3",
      bienVille: "Dakar",
      proprietaireNom: "Mamadou Diallo",
      locataireNom: "Awa Ndiaye",
    });
    expect(champs["quittance.total_chiffres"]).toBe("250 000");
    expect(champs["quittance.total_lettres"]).toBe("deux cent cinquante mille");
    expect(champs["bien.adresse"]).toBe("Rue 10, Sacré-Cœur 3, Dakar");
    expect(champs["paiement.date"]).toBe("03/12/2026");
  });
});
