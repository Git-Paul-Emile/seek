import { beforeEach, describe, expect, it, vi } from "vitest";

// Paiements en espèces enregistrés par le propriétaire : solde direct et signalement d'erreur par le locataire.

const prismaMock = vi.hoisted(() => ({
  bien: { findUnique: vi.fn() },
  echeancierLoyer: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
  transaction: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
  bailLocation: { findUnique: vi.fn() },
  locataire: { findUnique: vi.fn() },
  messageInterne: { create: vi.fn() },
  messageInterneLocataire: { create: vi.fn() },
  $transaction: vi.fn(),
  $executeRaw: vi.fn(),
}));
const quittanceMock = vi.hoisted(() => ({ genererQuittanceInterne: vi.fn() }));
const socketMock = vi.hoisted(() => ({
  emitTransactionStatus: vi.fn(),
  emitBadgeUpdate: vi.fn(),
  fetchAndEmitStatsGlobales: vi.fn(),
  emitBailUpdated: vi.fn(),
  emitBienUpdated: vi.fn(),
}));
const paiementEnLigneMock = vi.hoisted(() => ({ fermerPaiementsEnLigneEnAttente: vi.fn() }));
const notificationMock = vi.hoisted(() => ({
  envoyerConfirmationPaiement: vi.fn(),
  envoyerConfirmationPaiementProprietaire: vi.fn(),
  envoyerPaiementLocataire: vi.fn(),
  envoyerPreavisLocataire: vi.fn(),
  envoyerPreavisProprietaire: vi.fn(),
  envoyerResiliationLocataire: vi.fn(),
  envoyerResiliationProprietaire: vi.fn(),
  envoyerFinBailLocataire: vi.fn(),
  envoyerPaiementEspecesLocataire: vi.fn(),
  envoyerConfirmationEspecesProprietaire: vi.fn(),
}));

vi.mock("../config/database.js", () => ({ prisma: prismaMock }));
vi.mock("./quittance.service.js", () => quittanceMock);
vi.mock("./socket.service.js", () => socketMock);
vi.mock("./paiementEnLigne.service.js", () => paiementEnLigneMock);
vi.mock("./notification.service.js", () => notificationMock);
vi.mock("./configMonetisation.service.js", () => ({ getConfig: vi.fn() }));
vi.mock("../repositories/bail.repository.js", () => ({}));
vi.mock("../utils/monitoring.js", () => ({ signalerErreur: vi.fn(), signalerAlerte: vi.fn() }));

import { CODE_ERREUR_SIGNALEE_LOCATAIRE, enregistrerPaiementEspeces, signalerErreurPaiementLocataire } from "./bail.service.js";

const echeance = (id: string, mois: number, extra: Record<string, unknown> = {}) => ({
  id,
  bailId: "bail-1",
  bienId: "bien-1",
  proprietaireId: "proprio-1",
  locataireId: "loc-1",
  dateEcheance: new Date(Date.UTC(2026, mois, 1)),
  montant: 100_000,
  statut: "EN_RETARD",
  sourceEnregistrement: null,
  ...extra,
});

beforeEach(() => {
  // Le setup global réinitialise les implémentations après chaque test : on les repose ici.
  prismaMock.$transaction.mockImplementation(async (fn: (tx: typeof prismaMock) => Promise<unknown>) => fn(prismaMock));
  prismaMock.$executeRaw.mockResolvedValue(1);
  prismaMock.bien.findUnique.mockResolvedValue({ proprietaireId: "proprio-1", typeTransaction: null });
  prismaMock.echeancierLoyer.findFirst.mockResolvedValue(null);
  prismaMock.transaction.findFirst.mockResolvedValue(null);
  prismaMock.transaction.create.mockResolvedValue({});
  prismaMock.transaction.update.mockResolvedValue({});
  prismaMock.bailLocation.findUnique.mockResolvedValue(null);
  prismaMock.locataire.findUnique.mockResolvedValue({ prenom: "Awa", nom: "Diop" });
  prismaMock.messageInterne.create.mockResolvedValue({});
  prismaMock.messageInterneLocataire.create.mockResolvedValue({});
  quittanceMock.genererQuittanceInterne.mockResolvedValue(undefined);
  socketMock.emitBadgeUpdate.mockResolvedValue(undefined);
  socketMock.fetchAndEmitStatsGlobales.mockResolvedValue(undefined);
  paiementEnLigneMock.fermerPaiementsEnLigneEnAttente.mockResolvedValue(undefined);
});

describe("enregistrement d'un paiement en espèces par le propriétaire", () => {
  const avril = echeance("ech-avril", 3);
  const mai = echeance("ech-mai", 4);

  beforeEach(() => {
    prismaMock.echeancierLoyer.findUnique.mockResolvedValue(avril);
    prismaMock.echeancierLoyer.findMany.mockResolvedValue([avril, mai]);
  });

  it("solde les mois tout de suite, émet les quittances et ne demande aucune confirmation au locataire", async () => {
    prismaMock.echeancierLoyer.updateMany.mockResolvedValue({ count: 2 });

    await enregistrerPaiementEspeces("bien-1", "bail-1", "ech-avril", "proprio-1", {
      datePaiement: new Date("2026-05-03"),
      nombreMois: 2,
    });

    const ecriture = prismaMock.echeancierLoyer.updateMany.mock.calls[0]?.[0];
    expect(ecriture.where.id.in).toEqual(["ech-avril", "ech-mai"]);
    expect(ecriture.data).toMatchObject({
      statut: "PAYE",
      modePaiement: "Espèces",
      sourceEnregistrement: "PROPRIETAIRE",
      confirmeParProprietaire: true,
    });
    const statutsTransactions = prismaMock.transaction.create.mock.calls.map(([arg]) => arg.data.statut);
    expect(statutsTransactions).toEqual(["CONFIRME", "CONFIRME"]);
    expect(quittanceMock.genererQuittanceInterne).toHaveBeenCalledWith("ech-avril");
    expect(quittanceMock.genererQuittanceInterne).toHaveBeenCalledWith("ech-mai");
    expect(socketMock.emitBailUpdated).toHaveBeenCalledWith("proprio-1", "bien-1", "loc-1");
  });

  it("n'enregistre rien si un des mois a été réglé entre-temps", async () => {
    prismaMock.echeancierLoyer.updateMany.mockResolvedValue({ count: 1 });

    await expect(
      enregistrerPaiementEspeces("bien-1", "bail-1", "ech-avril", "proprio-1", {
        datePaiement: new Date("2026-05-03"),
        nombreMois: 2,
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(prismaMock.transaction.create).not.toHaveBeenCalled();
    expect(quittanceMock.genererQuittanceInterne).not.toHaveBeenCalled();
  });
});

describe("signalement d'une erreur par le locataire", () => {
  const payeParProprietaire = echeance("ech-avril", 3, { statut: "PAYE", sourceEnregistrement: "PROPRIETAIRE" });

  it("enregistre le motif sur la transaction sans toucher au paiement, et prévient le propriétaire", async () => {
    prismaMock.echeancierLoyer.findUnique.mockResolvedValue(payeParProprietaire);
    prismaMock.transaction.findFirst.mockResolvedValue({ id: "tx-1", metadata: { sourceEnregistrement: "PROPRIETAIRE" } });

    const resultat = await signalerErreurPaiementLocataire("loc-1", "ech-avril", "J'ai remis 80 000 FCFA, pas 100 000.");

    const ecriture = prismaMock.transaction.update.mock.calls[0]?.[0];
    expect(ecriture.where).toEqual({ id: "tx-1" });
    expect(ecriture.data.metadata).toMatchObject({
      sourceEnregistrement: "PROPRIETAIRE",
      anomalie: { code: CODE_ERREUR_SIGNALEE_LOCATAIRE, detail: "J'ai remis 80 000 FCFA, pas 100 000." },
    });
    expect(ecriture.data.statut).toBeUndefined();
    expect(prismaMock.echeancierLoyer.updateMany).not.toHaveBeenCalled();
    expect(resultat.erreurSignalee.motif).toBe("J'ai remis 80 000 FCFA, pas 100 000.");
    await vi.waitFor(() => expect(prismaMock.messageInterne.create).toHaveBeenCalledOnce());
    expect(prismaMock.messageInterne.create.mock.calls[0]?.[0].data.proprietaireId).toBe("proprio-1");
  });

  it("refuse un second signalement du même paiement", async () => {
    prismaMock.echeancierLoyer.findUnique.mockResolvedValue(payeParProprietaire);
    prismaMock.transaction.findFirst.mockResolvedValue({
      id: "tx-1",
      metadata: { anomalie: { code: CODE_ERREUR_SIGNALEE_LOCATAIRE, detail: "déjà", date: "2026-05-04T00:00:00.000Z" } },
    });

    await expect(signalerErreurPaiementLocataire("loc-1", "ech-avril", "Montant incorrect.")).rejects.toMatchObject({ statusCode: 409 });
    expect(prismaMock.transaction.update).not.toHaveBeenCalled();
  });

  it("refuse le paiement d'un autre locataire", async () => {
    prismaMock.echeancierLoyer.findUnique.mockResolvedValue(payeParProprietaire);

    await expect(signalerErreurPaiementLocataire("loc-2", "ech-avril", "Montant incorrect.")).rejects.toMatchObject({ statusCode: 403 });
  });

  it("refuse un paiement que le locataire a lui-même déclaré ou réglé en ligne", async () => {
    prismaMock.echeancierLoyer.findUnique.mockResolvedValue(echeance("ech-avril", 3, { statut: "PAYE", sourceEnregistrement: "SASPAY" }));

    await expect(signalerErreurPaiementLocataire("loc-1", "ech-avril", "Montant incorrect.")).rejects.toMatchObject({ statusCode: 400 });
  });
});
