import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakePayoutGateway } from "../test/fakes/fakePayoutGateway.js";

const prismaMock = vi.hoisted(() => ({
  verificationCompteVersement: { findUnique: vi.fn(), upsert: vi.fn(), update: vi.fn(), delete: vi.fn() },
  compteVersement: { findUnique: vi.fn(), upsert: vi.fn() },
  proprietaire: { findUnique: vi.fn() },
  $transaction: vi.fn(),
}));
const sms = vi.hoisted(() => ({ sendSms: vi.fn() }));
const relance = vi.hoisted(() => ({ relancerVersementsProprietaire: vi.fn(async () => undefined) }));
const gateway = vi.hoisted(() => ({ courant: null as unknown }));

vi.mock("../config/database.js", () => ({ prisma: prismaMock }));
vi.mock("./sms.service.js", () => sms);
vi.mock("./versementLoyer.service.js", async (original) => ({
  ...(await original<typeof import("./versementLoyer.service.js")>()),
  ...relance,
}));
vi.mock("./payment/index.js", () => ({ getPayoutGateway: () => gateway.courant }));
vi.mock("../utils/monitoring.js", () => ({ signalerErreur: vi.fn(), signalerAlerte: vi.fn() }));

import { confirmerCodeVerification, demanderCodeVerification, empreinteCode, normaliserNumero } from "./compteVersement.service.js";

beforeEach(() => {
  vi.clearAllMocks();
  gateway.courant = new FakePayoutGateway();
  sms.sendSms.mockResolvedValue({ success: true, messageRetour: "ok" });
  prismaMock.verificationCompteVersement.delete.mockResolvedValue({});
  prismaMock.$transaction.mockImplementation((fn: (tx: typeof prismaMock) => unknown) => fn(prismaMock));
});

describe("normaliserNumero", () => {
  it("accepte un numéro sénégalais avec ou sans indicatif, et refuse le reste", () => {
    expect(normaliserNumero("77 123 45 67", "SN")).toBe("771234567");
    expect(normaliserNumero("+221 77 123 45 67", "SN")).toBe("771234567");
    expect(normaliserNumero("33 123 45 67", "SN")).toBeNull();
    expect(normaliserNumero("7712", "SN")).toBeNull();
  });
});

describe("demanderCodeVerification", () => {
  it("envoie un code par SMS et n'en garde que l'empreinte", async () => {
    prismaMock.verificationCompteVersement.findUnique.mockResolvedValue(null);

    await demanderCodeVerification("proprio-1", { reseau: "wave_sn", numero: "771234567" });

    const message = sms.sendSms.mock.calls[0]![1] as string;
    const code = /(\d{6})/.exec(message)![1]!;
    const enregistre = prismaMock.verificationCompteVersement.upsert.mock.calls[0]![0].create;
    expect(sms.sendSms.mock.calls[0]![0]).toBe("221771234567");
    expect(enregistre.codeHash).toBe(empreinteCode("proprio-1", code));
    expect(JSON.stringify(enregistre)).not.toContain(code);
  });

  it("refuse un réseau absent de la liste du prestataire", async () => {
    await expect(demanderCodeVerification("proprio-1", { reseau: "inconnu", numero: "771234567" })).rejects.toMatchObject({ statusCode: 400 });
  });

  it("refuse un nouveau code moins d'une minute après le précédent", async () => {
    prismaMock.verificationCompteVersement.findUnique.mockResolvedValue({ envoyeLe: new Date() });
    await expect(demanderCodeVerification("proprio-1", { reseau: "wave_sn", numero: "771234567" })).rejects.toMatchObject({ statusCode: 429 });
    expect(sms.sendSms).not.toHaveBeenCalled();
  });
});

describe("confirmerCodeVerification", () => {
  const verification = (partiel: Record<string, unknown> = {}) => ({
    proprietaireId: "proprio-1",
    reseau: "wave_sn",
    reseauNom: "Wave",
    pays: "SN",
    numero: "771234567",
    codeHash: empreinteCode("proprio-1", "123456"),
    expireLe: new Date(Date.now() + 60_000),
    tentatives: 0,
    ...partiel,
  });

  it("compte un essai raté et indique les essais restants", async () => {
    prismaMock.verificationCompteVersement.findUnique.mockResolvedValue(verification());
    prismaMock.verificationCompteVersement.update.mockResolvedValue({ tentatives: 1 });

    await expect(confirmerCodeVerification("proprio-1", "000000")).rejects.toThrow("Encore 4 essais");
    expect(prismaMock.compteVersement.upsert).not.toHaveBeenCalled();
  });

  it("bloque après cinq essais", async () => {
    prismaMock.verificationCompteVersement.findUnique.mockResolvedValue(verification({ tentatives: 5 }));
    await expect(confirmerCodeVerification("proprio-1", "123456")).rejects.toMatchObject({ statusCode: 429 });
  });

  it("enregistre le numéro, prévient le propriétaire d'un changement et relance ses versements", async () => {
    prismaMock.verificationCompteVersement.findUnique.mockResolvedValue(verification());
    prismaMock.compteVersement.findUnique.mockResolvedValue({ numero: "780000000" });
    prismaMock.compteVersement.upsert.mockResolvedValue({ reseau: "wave_sn", reseauNom: "Wave", pays: "SN", numero: "771234567", verifieLe: new Date() });
    prismaMock.proprietaire.findUnique.mockResolvedValue({ telephone: "+221770000000" });

    const compte = await confirmerCodeVerification("proprio-1", "123456");

    expect(compte.numero).toBe("771234567");
    expect(sms.sendSms).toHaveBeenCalledWith("+221770000000", expect.stringContaining("a été remplacé"));
    expect(relance.relancerVersementsProprietaire).toHaveBeenCalledWith("proprio-1");
  });
});
