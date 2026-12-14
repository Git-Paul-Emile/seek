import { beforeEach, describe, expect, it, vi } from "vitest";

// Quota d'annonces : gratuit par défaut, relevé par le plus haut abonnement en cours.

const prismaMock = vi.hoisted(() => ({
  bien: { count: vi.fn() },
  abonnementProprietaire: { findMany: vi.fn() },
}));
const configMock = vi.hoisted(() => ({ getConfig: vi.fn() }));

vi.mock("../config/database.js", () => ({ prisma: prismaMock }));
vi.mock("./configMonetisation.service.js", () => configMock);
vi.mock("./paiementEnLigne.service.js", () => ({ estPaiementEnLigneDisponible: vi.fn(() => true), ouvrirSessionPaiement: vi.fn() }));
vi.mock("../config/external.js", () => ({ getFrontendBaseUrl: () => "https://seek.test" }));

import { getQuotaAnnonces, verifierQuotaAvantSoumission } from "./abonnement.service.js";

beforeEach(() => {
  configMock.getConfig.mockResolvedValue({ abonnementsActifs: true, quotaAnnoncesGratuites: 3 });
  prismaMock.abonnementProprietaire.findMany.mockResolvedValue([]);
  prismaMock.bien.count.mockResolvedValue(0);
});

describe("quota d'annonces des propriétaires", () => {
  it("applique le quota gratuit sans abonnement en cours", async () => {
    prismaMock.bien.count.mockResolvedValue(2);
    await expect(getQuotaAnnonces("proprio-1")).resolves.toMatchObject({ quota: 3, utilisees: 2, abonnementEnCours: null });
  });

  it("retient le quota de l'abonnement en cours quand il est plus élevé", async () => {
    prismaMock.abonnementProprietaire.findMany.mockResolvedValue([{ planNom: "Pro", quotaAnnonces: 15, dateFin: new Date("2027-01-01") }]);
    await expect(getQuotaAnnonces("proprio-1")).resolves.toMatchObject({ quota: 15 });
  });

  it("bloque une nouvelle soumission quand le quota est atteint, sans compter l'annonce soumise elle-même", async () => {
    prismaMock.bien.count.mockResolvedValue(3);

    await expect(verifierQuotaAvantSoumission("proprio-1", "bien-9")).rejects.toMatchObject({ statusCode: 403 });
    expect(prismaMock.bien.count.mock.calls[0]?.[0].where).toMatchObject({ id: { not: "bien-9" } });
  });

  it("n'applique aucun quota quand l'admin a coupé les abonnements", async () => {
    configMock.getConfig.mockResolvedValue({ abonnementsActifs: false, quotaAnnoncesGratuites: 3 });
    prismaMock.bien.count.mockResolvedValue(50);

    await expect(verifierQuotaAvantSoumission("proprio-1", "bien-9")).resolves.toBeUndefined();
  });
});
