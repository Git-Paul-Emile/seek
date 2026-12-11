import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  echeancierLoyer: { findUnique: vi.fn(), findMany: vi.fn() },
  locataire: { findUnique: vi.fn() },
}));
const ouvrirSession = vi.hoisted(() => vi.fn());

vi.mock("../config/database.js", () => ({ prisma: prismaMock }));
vi.mock("./socket.service.js", () => ({ emitTransactionStatus: vi.fn(), emitBadgeUpdate: vi.fn(async () => undefined) }));
vi.mock("./paiementEnLigne.service.js", () => ({ estPaiementEnLigneDisponible: () => true, ouvrirSessionPaiement: ouvrirSession }));

import { initierPaiementMobileMoney } from "./mobileMoney.service.js";
import type { DemandeSessionPaiement } from "./paiementEnLigne.service.js";

const echeance = (id: string, mois: number, statut = "EN_RETARD") => ({
  id,
  statut,
  montant: 50000,
  dateEcheance: new Date(Date.UTC(2026, mois, 5)),
});

const echeanceComplete = (id: string, mois: number) => ({
  ...echeance(id, mois),
  locataireId: "locataire-1",
  proprietaireId: "proprio-1",
  bailId: "bail-1",
  bienId: "bien-1",
  bail: { bien: { id: "bien-1", titre: "Studio Almadies" } },
});

const demandeEnvoyee = () => ouvrirSession.mock.calls.at(-1)?.[0] as DemandeSessionPaiement;

beforeEach(() => {
  prismaMock.echeancierLoyer.findUnique.mockReset();
  prismaMock.echeancierLoyer.findMany.mockReset();
  prismaMock.locataire.findUnique.mockReset();
  ouvrirSession.mockReset();
  prismaMock.locataire.findUnique.mockResolvedValue({ telephone: "+221770000000", email: "awa@test.sn", prenom: "Awa", nom: "Diop" });
  prismaMock.echeancierLoyer.findMany.mockResolvedValue([echeance("sept", 8), echeance("oct", 9), echeance("nov", 10, "A_VENIR")]);
  ouvrirSession.mockResolvedValue({ transactionId: "tx-1", checkoutUrl: "https://pay.test/1", reutilisee: false });
});

describe("paiement en ligne des loyers", () => {
  it("refuse de payer un mois si un mois précédent reste à régler", async () => {
    prismaMock.echeancierLoyer.findUnique.mockResolvedValue(echeanceComplete("oct", 9));

    await expect(initierPaiementMobileMoney({ locataireId: "locataire-1", echeanceId: "oct", nombreMois: 1 })).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining("septembre 2026"),
    });
    expect(ouvrirSession).not.toHaveBeenCalled();
  });

  it("règle plusieurs mois consécutifs en une seule page de paiement, au montant total", async () => {
    prismaMock.echeancierLoyer.findUnique.mockResolvedValue(echeanceComplete("sept", 8));

    const resultat = await initierPaiementMobileMoney({ locataireId: "locataire-1", echeanceId: "sept", nombreMois: 2 });

    expect(resultat).toMatchObject({ nombreMois: 2, montant: 100000 });
    expect(demandeEnvoyee().transaction).toMatchObject({ montant: 100000, echeanceId: "sept", metadata: { echeance_ids: ["sept", "oct"] } });
    expect(demandeEnvoyee().checkout.description).toContain("2 mois");
  });

  it("ne reprend une page de paiement que pour exactement les mêmes mois", async () => {
    prismaMock.echeancierLoyer.findUnique.mockResolvedValue(echeanceComplete("sept", 8));
    await initierPaiementMobileMoney({ locataireId: "locataire-1", echeanceId: "sept", nombreMois: 2 });

    const estReutilisable = demandeEnvoyee().estReutilisable;
    const enAttente = (ids: string[]) => ({ metadata: { echeance_ids: ids }, echeanceId: "sept" }) as never;
    expect(estReutilisable?.(enAttente(["sept", "oct"]))).toBe(true);
    expect(estReutilisable?.(enAttente(["sept"]))).toBe(false);
  });

  it("refuse plus de mois qu'il n'en reste à régler", async () => {
    prismaMock.echeancierLoyer.findUnique.mockResolvedValue(echeanceComplete("sept", 8));

    await expect(initierPaiementMobileMoney({ locataireId: "locataire-1", echeanceId: "sept", nombreMois: 5 })).rejects.toMatchObject({ statusCode: 400 });
  });
});
