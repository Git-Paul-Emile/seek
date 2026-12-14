import { beforeEach, describe, expect, it, vi } from "vitest";

// Espaces événementiels : disponibilité tenue par le propriétaire et retour automatique à « disponible ».

const prismaMock = vi.hoisted(() => ({
  bien: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  tarifSalle: { findMany: vi.fn() },
}));
const cacheMock = vi.hoisted(() => ({ invalidateAnnoncesCache: vi.fn() }));

vi.mock("../config/database.js", () => ({ prisma: prismaMock }));
vi.mock("./cache.service.js", () => cacheMock);

import { enregistrerDisponibilite, getSallePublique, remettreSallesDisponibles } from "./salle.service.js";
import { disponibiliteSalleSchema } from "../validators/salle.validator.js";
import { jourLocal } from "../utils/fuseauHoraire.js";

const salle = {
  id: "bien-1",
  proprietaireId: "proprio-1",
  usage: "EVENEMENTIEL",
  capaciteAccueil: 200,
  disponibiliteSalle: "DISPONIBLE",
  disponibleLe: null,
  statutAnnonce: "PUBLIE",
  actif: true,
};

const dansJours = (n: number) => {
  const [a, m, j] = jourLocal().split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, j + n)).toISOString().slice(0, 10);
};

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.tarifSalle.findMany.mockResolvedValue([]);
});

describe("disponibiliteSalleSchema", () => {
  it("accepte « disponible » sans date", () => {
    expect(disponibiliteSalleSchema.safeParse({ statut: "DISPONIBLE" }).success).toBe(true);
  });

  it("exige une date future pour une salle réservée ou en maintenance", () => {
    expect(disponibiliteSalleSchema.safeParse({ statut: "RESERVEE" }).success).toBe(false);
    expect(disponibiliteSalleSchema.safeParse({ statut: "EN_MAINTENANCE", disponibleLe: jourLocal() }).success).toBe(false);
    expect(disponibiliteSalleSchema.safeParse({ statut: "RESERVEE", disponibleLe: dansJours(3) }).success).toBe(true);
  });

  it("refuse une date à plus de deux ans", () => {
    expect(disponibiliteSalleSchema.safeParse({ statut: "EN_MAINTENANCE", disponibleLe: dansJours(800) }).success).toBe(false);
  });
});

describe("enregistrerDisponibilite", () => {
  it("enregistre la date de retour d'une salle en maintenance", async () => {
    prismaMock.bien.findUnique.mockResolvedValue(salle);
    const jour = dansJours(5);
    prismaMock.bien.update.mockResolvedValue({ ...salle, disponibiliteSalle: "EN_MAINTENANCE", disponibleLe: new Date(`${jour}T00:00:00Z`) });

    const resultat = await enregistrerDisponibilite("bien-1", "proprio-1", { statut: "EN_MAINTENANCE", disponibleLe: jour });

    expect(prismaMock.bien.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { disponibiliteSalle: "EN_MAINTENANCE", disponibleLe: new Date(`${jour}T00:00:00Z`) } })
    );
    expect(resultat.disponibilite).toEqual({ statut: "EN_MAINTENANCE", disponibleLe: jour });
    expect(cacheMock.invalidateAnnoncesCache).toHaveBeenCalled();
  });

  it("efface la date quand la salle redevient disponible", async () => {
    prismaMock.bien.findUnique.mockResolvedValue({ ...salle, disponibiliteSalle: "RESERVEE" });
    prismaMock.bien.update.mockResolvedValue(salle);

    await enregistrerDisponibilite("bien-1", "proprio-1", { statut: "DISPONIBLE" });

    expect(prismaMock.bien.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { disponibiliteSalle: "DISPONIBLE", disponibleLe: null } })
    );
  });

  it("refuse la salle d'un autre propriétaire", async () => {
    prismaMock.bien.findUnique.mockResolvedValue(salle);
    await expect(enregistrerDisponibilite("bien-1", "autre", { statut: "DISPONIBLE" })).rejects.toMatchObject({ statusCode: 403 });
    expect(prismaMock.bien.update).not.toHaveBeenCalled();
  });

  it("refuse un bien qui n'est pas un espace événementiel", async () => {
    prismaMock.bien.findUnique.mockResolvedValue({ ...salle, usage: "HABITATION" });
    await expect(enregistrerDisponibilite("bien-1", "proprio-1", { statut: "DISPONIBLE" })).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("getSallePublique", () => {
  it("ne montre pas une salle non publiée", async () => {
    prismaMock.bien.findUnique.mockResolvedValue({ ...salle, statutAnnonce: "BROUILLON" });
    await expect(getSallePublique("bien-1")).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("remettreSallesDisponibles", () => {
  it("remet disponibles les salles dont la date de retour est atteinte", async () => {
    prismaMock.bien.updateMany.mockResolvedValue({ count: 2 });

    expect(await remettreSallesDisponibles()).toBe(2);
    expect(prismaMock.bien.updateMany).toHaveBeenCalledWith({
      where: {
        disponibiliteSalle: { in: ["RESERVEE", "EN_MAINTENANCE"] },
        disponibleLe: { lte: new Date(`${jourLocal()}T00:00:00.000Z`) },
      },
      data: { disponibiliteSalle: "DISPONIBLE", disponibleLe: null },
    });
  });
});
