import { describe, expect, it } from "vitest";
import { disponibiliteAffichee, jourLisible } from "./disponibiliteSalle";

describe("disponibiliteAffichee", () => {
  it("garde une salle réservée tant que la date de retour n'est pas atteinte", () => {
    expect(disponibiliteAffichee({ statut: "RESERVEE", disponibleLe: "2026-12-20" }, "2026-12-19")).toEqual({
      statut: "RESERVEE",
      disponibleLe: "2026-12-20",
    });
  });

  it("affiche disponible dès le jour de retour, avant le passage de la tâche serveur", () => {
    expect(disponibiliteAffichee({ statut: "EN_MAINTENANCE", disponibleLe: "2026-12-20" }, "2026-12-20")).toEqual({
      statut: "DISPONIBLE",
      disponibleLe: null,
    });
  });
});

describe("jourLisible", () => {
  it("écrit la date en toutes lettres, avec « 1er » pour le premier du mois", () => {
    expect(jourLisible("2026-12-20")).toBe("20 décembre 2026");
    expect(jourLisible("2027-03-01")).toBe("1er mars 2027");
  });
});
