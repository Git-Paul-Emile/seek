import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => {
  const mock = {
    charge: { findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn(), create: vi.fn() },
    categorieCharge: { findUnique: vi.fn(), findFirst: vi.fn(), delete: vi.fn() },
    chargeHistorique: { create: vi.fn(), findMany: vi.fn() },
    $transaction: vi.fn(),
  };
  mock.$transaction.mockImplementation((fn: (tx: typeof mock) => unknown) => fn(mock));
  return mock;
});

vi.mock("../config/database.js", () => ({ prisma: prismaMock }));
const fraisMock = vi.hoisted(() => ({ getFraisVersements: vi.fn() }));
vi.mock("./versementLoyer.service.js", () => fraisMock);
vi.mock("../utils/fuseauHoraire.js", async (original) => ({
  ...(await original<typeof import("../utils/fuseauHoraire.js")>()),
  jourLocal: () => "2026-12-14",
}));

import { getResumeCharges, resilierCharge, supprimerCategorie } from "./charge.service.js";

const jour = (j: string) => new Date(`${j}T00:00:00.000Z`);
const ADMIN = { id: "admin-1", email: "admin@seek.sn" };
let n = 0;
const charge = (partiel: Record<string, unknown> = {}) => ({
  id: `charge-${++n}`,
  nom: "Hébergement backend",
  description: null,
  categorie: { id: "cat-heb", nom: "Hébergement" },
  categorieId: "cat-heb",
  fournisseur: "Render",
  montant: 15_000,
  periodicite: "MOIS",
  dateDebut: jour("2026-01-01"),
  prochaineEcheance: jour("2026-12-30"),
  dateFin: null,
  statut: "ACTIF",
  createdAt: new Date(),
  updatedAt: new Date(),
  ...partiel,
});

beforeEach(() => {
  vi.clearAllMocks();
  fraisMock.getFraisVersements.mockResolvedValue({ moisEnCours: 0, anneeEnCours: 0, estimationMensuelle: 0 });
  prismaMock.$transaction.mockImplementation((fn: (tx: typeof prismaMock) => unknown) => fn(prismaMock));
});

describe("getResumeCharges", () => {
  it("donne les indicateurs de l'exemple : 47 667 FCFA par mois, 572 000 FCFA par an, 4 services", async () => {
    prismaMock.charge.findMany.mockResolvedValue([
      charge({ montant: 15_000 }),
      charge({ nom: "Stockage", categorie: { id: "cat-sto", nom: "Stockage" }, montant: 10_000, prochaineEcheance: jour("2026-12-20") }),
      charge({ nom: "Nom de domaine", categorie: { id: "cat-dom", nom: "Nom de domaine" }, montant: 12_000, periodicite: "ANNEE", prochaineEcheance: jour("2027-06-01") }),
      charge({ nom: "Service SMS", categorie: { id: "cat-com", nom: "Communication" }, montant: 5_000, periodicite: "SEMAINE", prochaineEcheance: jour("2026-12-15") }),
      // Ne comptent pas dans les charges actives :
      charge({ nom: "Ancien VPS", statut: "RESILIE", dateFin: jour("2026-12-01") }),
      charge({ nom: "Publicité", categorie: { id: "cat-mkt", nom: "Marketing" }, montant: 25_000, periodicite: "PONCTUELLE", prochaineEcheance: null, dateDebut: jour("2026-12-05") }),
    ]);

    const resume = await getResumeCharges();

    expect(resume.totauxEstimes).toEqual({ JOUR: 1_567, SEMAINE: 11_000, MOIS: 47_667, ANNEE: 572_000 });
    expect(resume.servicesActifs).toBe(4);
    expect(resume.repartition.map((r) => [r.categorie.nom, r.mensuel])).toEqual([
      ["Communication", 21_667],
      ["Hébergement", 15_000],
      ["Stockage", 10_000],
      ["Nom de domaine", 1_000],
    ]);
    // Échéances dans les 30 jours, la plus proche d'abord.
    expect(resume.prochainesEcheances.charges.map((c) => c.nom)).toEqual(["Service SMS", "Stockage", "Hébergement backend"]);
    expect(resume.ponctuelles).toEqual({ moisEnCours: 25_000, anneeEnCours: 25_000, nombreAnnee: 1 });
  });
});

describe("resilierCharge", () => {
  it("résilie à la date de fin et trace l'état d'avant et d'après", async () => {
    const avant = charge();
    prismaMock.charge.findUnique.mockResolvedValue(avant);
    prismaMock.charge.update.mockResolvedValue({ ...avant, statut: "RESILIE", dateFin: jour("2026-12-31") });

    const resultat = await resilierCharge(avant.id, "2026-12-31", ADMIN);

    expect(prismaMock.charge.update).toHaveBeenCalledWith(expect.objectContaining({ data: { statut: "RESILIE", dateFin: jour("2026-12-31") } }));
    expect(prismaMock.chargeHistorique.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: "RESILIATION",
        adminEmail: "admin@seek.sn",
        avant: expect.objectContaining({ statut: "ACTIF", dateFin: null }),
        apres: expect.objectContaining({ statut: "RESILIE", dateFin: "2026-12-31" }),
      }),
    });
    // Résiliée au 31 : elle compte encore aujourd'hui.
    expect(resultat.estActive).toBe(true);
  });

  it("refuse de résilier une dépense ponctuelle", async () => {
    prismaMock.charge.findUnique.mockResolvedValue(charge({ periodicite: "PONCTUELLE", prochaineEcheance: null }));
    await expect(resilierCharge("x", "2026-12-31", ADMIN)).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("supprimerCategorie", () => {
  it("refuse de supprimer une catégorie qui classe encore des charges", async () => {
    prismaMock.categorieCharge.findUnique.mockResolvedValue({ id: "cat", _count: { charges: 2 } });
    await expect(supprimerCategorie("cat")).rejects.toMatchObject({ statusCode: 409 });
    expect(prismaMock.categorieCharge.delete).not.toHaveBeenCalled();
  });
});

describe("frais de versement des loyers", () => {
  it("ajoute leur estimation mensuelle aux totaux et à la répartition, et donne leurs montants réels à part", async () => {
    prismaMock.charge.findMany.mockResolvedValue([charge({ montant: 15_000 })]);
    fraisMock.getFraisVersements.mockResolvedValue({ moisEnCours: 1_200, anneeEnCours: 9_000, estimationMensuelle: 3_000 });

    const resume = await getResumeCharges();

    expect(resume.totauxEstimes.MOIS).toBe(18_000);
    expect(resume.totauxEstimes.ANNEE).toBe(216_000);
    expect(resume.servicesActifs).toBe(1);
    expect(resume.repartition.map((r) => [r.categorie.nom, r.mensuel])).toEqual([
      ["Hébergement", 15_000],
      ["Frais de versement des loyers", 3_000],
    ]);
    expect(resume.fraisVersements).toEqual({ moisEnCours: 1_200, anneeEnCours: 9_000, estimationMensuelle: 3_000 });
  });
});
