import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakePayoutGateway } from "../test/fakes/fakePayoutGateway.js";

// Versement des loyers : réservation unique de l'envoi, clé d'idempotence stable, frais à la charge de Seek.

type Versement = Record<string, unknown> & { id: string; statut: string };

const etat = vi.hoisted(() => ({ versements: new Map<string, Record<string, unknown>>(), messages: [] as unknown[], actif: true, compte: null as unknown }));

/** Prisma réduit aux requêtes du service, sur un état en mémoire. */
const prismaMock = vi.hoisted(() => {
  const correspond = (v: Record<string, unknown>, where: Record<string, unknown>): boolean =>
    Object.entries(where).every(([cle, attendu]) => {
      if (cle === "OR") return (attendu as Record<string, unknown>[]).some((w) => correspond(v, w));
      const valeur = v[cle];
      if (attendu === null) return valeur === null || valeur === undefined;
      if (typeof attendu === "object" && attendu !== null && !(attendu instanceof Date)) {
        const op = attendu as Record<string, unknown>;
        if ("lte" in op) return valeur instanceof Date && valeur <= (op.lte as Date);
        if ("lt" in op) return valeur instanceof Date && valeur < (op.lt as Date);
        if ("not" in op) return valeur !== op.not && valeur !== undefined;
      }
      return valeur === attendu;
    });
  const appliquer = (v: Record<string, unknown>, data: Record<string, unknown>) => {
    for (const [cle, valeur] of Object.entries(data)) {
      v[cle] = typeof valeur === "object" && valeur !== null && "increment" in valeur ? (v[cle] as number) + (valeur as { increment: number }).increment : valeur;
    }
  };
  return {
    versementLoyer: {
      updateMany: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        let count = 0;
        for (const v of etat.versements.values()) if (correspond(v, where)) { appliquer(v, data); count += 1; }
        return { count };
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const v = etat.versements.get(where.id)!;
        appliquer(v, data);
        return { ...v };
      }),
      findUnique: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const v = [...etat.versements.values()].find((x) => correspond(x, where));
        return v ? { ...v } : null;
      }),
      findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => ({
        ...etat.versements.get(where.id)!,
        proprietaire: { prenom: "Awa", nom: "Diop", telephone: "+221770000000", email: null, compteVersement: etat.compte },
      })),
    },
    messageInterne: { create: vi.fn(async ({ data }: { data: unknown }) => etat.messages.push(data)) },
  };
});

vi.mock("../config/database.js", () => ({ prisma: prismaMock }));
vi.mock("./configMonetisation.service.js", () => ({ estVersementAutomatiqueActif: async () => etat.actif }));
vi.mock("./socket.service.js", () => ({ emitBadgeUpdate: vi.fn(async () => undefined) }));
const monitoring = vi.hoisted(() => ({ signalerAlerte: vi.fn(), signalerErreur: vi.fn() }));
vi.mock("../utils/monitoring.js", () => monitoring);

import { cleIdempotence, delaiAvantEssai, envoyerVersement, traiterEvenementVersement, verifierVersement } from "./versementLoyer.service.js";

const MAINTENANT = new Date("2026-12-14T10:00:00Z");
let gateway: FakePayoutGateway;
const deps = () => ({ gateway, maintenant: () => MAINTENANT });
const COMPTE = { reseau: "wave_sn", numero: "771234567", pays: "SN" };

const ajouterVersement = (partiel: Partial<Versement> = {}): Versement => {
  const v: Versement = {
    id: "v-1",
    proprietaireId: "proprio-1",
    bailId: "bail-1",
    bienId: "bien-1",
    echeanceIds: ["e-1"],
    montant: 100_000,
    devise: "XOF",
    statut: "A_VERSER",
    generation: 1,
    tentatives: 0,
    prochainEssaiLe: null,
    reseau: null,
    numero: null,
    payoutId: null,
    envoyeLe: null,
    ...partiel,
  };
  etat.versements.set(v.id, v);
  return v;
};
const lire = (id = "v-1") => etat.versements.get(id)!;

beforeEach(() => {
  vi.clearAllMocks();
  etat.versements.clear();
  etat.messages.length = 0;
  etat.actif = true;
  etat.compte = COMPTE;
  gateway = new FakePayoutGateway();
});

describe("envoyerVersement", () => {
  it("envoie le montant dû au numéro vérifié avec une clé d'idempotence propre au versement", async () => {
    ajouterVersement();

    expect(await envoyerVersement("v-1", deps())).toBe("ENVOYE");
    expect(gateway.requetes).toEqual([
      expect.objectContaining({ amount: 100_000, currency: "XOF", country: "SN", network: "wave_sn", msisdn: "771234567", idempotencyKey: "seek-versement-v-1-1" }),
    ]);
    expect(lire()).toMatchObject({ statut: "EN_COURS", payoutId: "payout-1", reseau: "wave_sn", numero: "771234567" });
  });

  it("n'envoie rien quand les versements automatiques sont coupés", async () => {
    ajouterVersement();
    etat.actif = false;

    expect(await envoyerVersement("v-1", deps())).toBe("SUSPENDU");
    expect(gateway.requetes).toHaveLength(0);
    expect(lire().statut).toBe("A_VERSER");
  });

  it("ne l'envoie qu'une fois quand deux traitements le prennent en même temps", async () => {
    ajouterVersement();

    const resultats = await Promise.all([envoyerVersement("v-1", deps()), envoyerVersement("v-1", deps())]);

    expect(resultats.sort()).toEqual(["DEJA_PRIS", "ENVOYE"]);
    expect(gateway.requetes).toHaveLength(1);
  });

  it("attend que le propriétaire enregistre un numéro, sans compter d'essai", async () => {
    ajouterVersement();
    etat.compte = null;

    expect(await envoyerVersement("v-1", deps())).toBe("SANS_COMPTE");
    expect(lire()).toMatchObject({ statut: "A_VERSER", tentatives: 0 });
    expect(gateway.requetes).toHaveLength(0);
  });

  it("réessaie après un échec avec la même clé et le même destinataire, même si le numéro a changé entre-temps", async () => {
    ajouterVersement();
    gateway.prochaineErreur = new Error("SASPay indisponible");

    expect(await envoyerVersement("v-1", deps())).toBe("REPORTE");
    expect(lire()).toMatchObject({ statut: "A_VERSER", tentatives: 1 });
    expect((lire().prochainEssaiLe as Date).getTime()).toBe(MAINTENANT.getTime() + delaiAvantEssai(1));

    etat.compte = { reseau: "orange_sn", numero: "781111111", pays: "SN" };
    lire().prochainEssaiLe = null;
    expect(await envoyerVersement("v-1", deps())).toBe("ENVOYE");
    const [premier, second] = gateway.requetes;
    expect(second).toEqual(premier);
  });
});

describe("verifierVersement", () => {
  it("passe le versement en « versé », enregistre les frais payés par Seek et prévient le propriétaire", async () => {
    ajouterVersement({ statut: "EN_COURS", payoutId: "payout-9", numero: "771234567" });
    gateway.verse("payout-9", 100_000, 1_500);

    await verifierVersement("v-1", deps());

    expect(lire()).toMatchObject({ statut: "VERSE", montantRecu: 100_000, montantDebite: 101_500, fraisSeek: 1_500 });
    expect(etat.messages).toEqual([expect.objectContaining({ titre: "Loyer versé" })]);
    expect(monitoring.signalerAlerte).not.toHaveBeenCalled();
  });

  it("alerte l'équipe si le propriétaire n'a pas reçu la somme due", async () => {
    ajouterVersement({ statut: "EN_COURS", payoutId: "payout-9", numero: "771234567" });
    gateway.verifications.set("payout-9", {
      status: "SUCCESS",
      currency: "XOF",
      requestedAmount: "100000.00",
      debitedAmount: "100000.00",
      netAmount: "98500.00",
      feeChargeMode: "DEDUCTED",
    });

    await verifierVersement("v-1", deps());

    expect(monitoring.signalerAlerte).toHaveBeenCalledWith(expect.stringContaining("incomplet"), "versement.incomplet", expect.anything());
  });

  it("marque le versement refusé et prévient le propriétaire et l'équipe", async () => {
    ajouterVersement({ statut: "EN_COURS", payoutId: "payout-9", numero: "771234567" });
    gateway.verifications.set("payout-9", { status: "FAILED", currency: "XOF", requestedAmount: null, debitedAmount: null, netAmount: null, feeChargeMode: null });

    await verifierVersement("v-1", deps());

    expect(lire().statut).toBe("ECHEC");
    expect(etat.messages).toEqual([expect.objectContaining({ titre: "Versement de loyer refusé" })]);
  });
});

describe("traiterEvenementVersement", () => {
  it("laisse aux paiements entrants un événement qui ne concerne aucun versement", async () => {
    expect(await traiterEvenementVersement({ type: "PAYMENT_SUCCEEDED", paymentId: "pay-entrant" }, deps())).toBe(false);
  });
});

describe("cleIdempotence", () => {
  it("change à chaque relance manuelle", () => {
    expect(cleIdempotence({ id: "v-1", generation: 1 })).not.toBe(cleIdempotence({ id: "v-1", generation: 2 }));
  });
});
