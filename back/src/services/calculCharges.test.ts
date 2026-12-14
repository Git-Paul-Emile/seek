import { describe, expect, it } from "vitest";
import { diviserArrondi, equivalents, estActiveLe, rattraperEcheance, totaux, type ChargeCalcul } from "./calculCharges.js";

const charge = (partiel: Partial<ChargeCalcul>): ChargeCalcul => ({
  montant: 10_000,
  periodicite: "MOIS",
  statut: "ACTIF",
  dateDebut: "2026-01-01",
  dateFin: null,
  ...partiel,
});

// Exemple du cahier des charges : 47 667 FCFA par mois, 572 000 FCFA par an.
const EXEMPLE = [
  charge({ montant: 15_000, periodicite: "MOIS" }), // hébergement backend
  charge({ montant: 10_000, periodicite: "MOIS" }), // stockage
  charge({ montant: 12_000, periodicite: "ANNEE" }), // nom de domaine
  charge({ montant: 5_000, periodicite: "SEMAINE" }), // service SMS
];

describe("equivalents", () => {
  it("garde le montant saisi pour sa périodicité et estime les autres", () => {
    expect(equivalents({ montant: 5_000, periodicite: "SEMAINE" })).toEqual({
      JOUR: { montant: 712, estime: true }, // 260 000 / 365 = 712,33
      SEMAINE: { montant: 5_000, estime: false },
      MOIS: { montant: 21_667, estime: true }, // 260 000 / 12 = 21 666,67
      ANNEE: { montant: 260_000, estime: true },
    });
  });

  it("n'en donne pas pour une dépense ponctuelle", () => {
    expect(equivalents({ montant: 50_000, periodicite: "PONCTUELLE" })).toBeNull();
  });
});

describe("totaux", () => {
  it("retrouve les montants de l'exemple, arrondis une seule fois sur le total exact", () => {
    const { annuelExact, parPeriode } = totaux(EXEMPLE, "2026-12-14");
    expect(annuelExact).toBe(572_000);
    expect(parPeriode).toEqual({ JOUR: 1_567, SEMAINE: 11_000, MOIS: 47_667, ANNEE: 572_000 });
  });

  it("ignore les dépenses ponctuelles, les charges suspendues et celles qui n'ont pas commencé", () => {
    const { annuelExact } = totaux(
      [
        charge({ montant: 1_000 }),
        charge({ montant: 99_000, periodicite: "PONCTUELLE" }),
        charge({ montant: 99_000, statut: "SUSPENDU" }),
        charge({ montant: 99_000, dateDebut: "2027-01-01" }),
      ],
      "2026-12-14"
    );
    expect(annuelExact).toBe(12_000);
  });
});

describe("estActiveLe", () => {
  it("compte une charge résiliée jusqu'à la veille de sa date de fin", () => {
    const resiliee = charge({ statut: "RESILIE", dateFin: "2026-12-20" });
    expect(estActiveLe(resiliee, "2026-12-19")).toBe(true);
    expect(estActiveLe(resiliee, "2026-12-20")).toBe(false);
  });
});

describe("diviserArrondi", () => {
  it("arrondit à l'unité la plus proche, la moitié vers le haut", () => {
    expect(diviserArrondi(5, 2)).toBe(3);
    expect(diviserArrondi(4, 3)).toBe(1);
    expect(diviserArrondi(0, 12)).toBe(0);
  });
});

describe("rattraperEcheance", () => {
  it("avance une échéance passée jusqu'à aujourd'hui ou après", () => {
    expect(rattraperEcheance("2026-11-30", "MOIS", "2026-12-14")).toBe("2026-12-30");
    expect(rattraperEcheance("2026-12-01", "SEMAINE", "2026-12-14")).toBe("2026-12-15");
    expect(rattraperEcheance("2026-12-14", "JOUR", "2026-12-14")).toBe("2026-12-14");
  });

  it("ramène le 31 au dernier jour d'un mois plus court", () => {
    expect(rattraperEcheance("2027-01-31", "MOIS", "2027-02-01")).toBe("2027-02-28");
    expect(rattraperEcheance("2028-02-29", "ANNEE", "2028-03-01")).toBe("2029-02-28");
  });
});
