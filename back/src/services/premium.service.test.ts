import { beforeEach, describe, expect, it, vi } from "vitest";

// Interrupteur admin « Mises en avant payantes » : coupé, aucun nouvel achat n'est possible.

const prismaMock = vi.hoisted(() => ({
  bien: { findFirst: vi.fn(), findMany: vi.fn() },
  proprietaire: { findUnique: vi.fn() },
  formulePremium: { findMany: vi.fn() },
}));
const paiementEnLigneMock = vi.hoisted(() => ({
  estPaiementEnLigneDisponible: vi.fn(),
  ouvrirSessionPaiement: vi.fn(),
}));
const configMock = vi.hoisted(() => ({ estMiseEnAvantActive: vi.fn() }));

vi.mock("../config/database.js", () => ({ prisma: prismaMock }));
vi.mock("./paiementEnLigne.service.js", () => paiementEnLigneMock);
vi.mock("./configMonetisation.service.js", () => configMock);
vi.mock("../config/external.js", () => ({ getFrontendBaseUrl: () => "https://seek.test" }));

import { initierPaiementPremium } from "./premium.service.js";

const demande = { bienId: "bien-1", proprietaireId: "proprio-1", formuleId: "BOOST_7J" };

beforeEach(() => {
  // Le setup global réinitialise les implémentations après chaque test : on les repose ici.
  paiementEnLigneMock.estPaiementEnLigneDisponible.mockReturnValue(true);
  paiementEnLigneMock.ouvrirSessionPaiement.mockResolvedValue({ transactionId: "tx-1", checkoutUrl: "https://pay.test/1" });
  prismaMock.bien.findFirst.mockResolvedValue({ id: "bien-1", titre: "Studio", estMisEnAvant: false, dateFinPromotion: null });
  prismaMock.bien.findMany.mockResolvedValue([]);
  prismaMock.proprietaire.findUnique.mockResolvedValue({ id: "proprio-1", prenom: "Awa", nom: "Diop", email: "awa@test.sn", telephone: "+221770000000" });
  prismaMock.formulePremium.findMany.mockResolvedValue([
    { code: "BOOST_7J", nom: "Boost 7 jours", dureeJours: 7, prix: 2500, accroche: "", description: "", idealPour: [], populer: false },
  ]);
});

describe("achat d'une mise en avant", () => {
  it("est refusé quand l'administration a coupé les mises en avant, sans ouvrir de paiement", async () => {
    configMock.estMiseEnAvantActive.mockResolvedValue(false);

    await expect(initierPaiementPremium(demande)).rejects.toMatchObject({ statusCode: 503 });
    expect(paiementEnLigneMock.ouvrirSessionPaiement).not.toHaveBeenCalled();
  });

  it("ouvre la session de paiement quand les mises en avant sont actives", async () => {
    configMock.estMiseEnAvantActive.mockResolvedValue(true);

    await expect(initierPaiementPremium(demande)).resolves.toEqual({ transactionId: "tx-1", checkoutUrl: "https://pay.test/1" });
    expect(paiementEnLigneMock.ouvrirSessionPaiement).toHaveBeenCalledOnce();
  });
});
