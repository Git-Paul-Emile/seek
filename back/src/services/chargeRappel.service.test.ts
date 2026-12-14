import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  admin: { findMany: vi.fn() },
  charge: { findMany: vi.fn(), update: vi.fn() },
  chargeRappel: { create: vi.fn(), delete: vi.fn() },
}));
const mailMock = vi.hoisted(() => ({ sendMail: vi.fn() }));

vi.mock("../config/database.js", () => ({ prisma: prismaMock }));
vi.mock("../utils/mailer.js", () => mailMock);
vi.mock("../utils/monitoring.js", () => ({ signalerErreur: vi.fn() }));
vi.mock("../config/external.js", () => ({ getFrontendBaseUrl: () => "https://seek.test" }));

import { avancerEcheancesPassees, envoyerRappelsEcheances } from "./chargeRappel.service.js";

const jour = (j: string) => new Date(`${j}T00:00:00.000Z`);
const charge = (echeance: string, partiel: Record<string, unknown> = {}) => ({
  id: "charge-1",
  nom: "Hébergement backend",
  fournisseur: "Render",
  montant: 15_000,
  periodicite: "MOIS",
  prochaineEcheance: jour(echeance),
  dateFin: null,
  ...partiel,
});

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.admin.findMany.mockResolvedValue([{ email: "admin@seek.sn" }]);
  prismaMock.chargeRappel.create.mockResolvedValue({ id: "rappel-1" });
  prismaMock.chargeRappel.delete.mockResolvedValue({ id: "rappel-1" });
  mailMock.sendMail.mockResolvedValue({ id: "mail-1" });
});

describe("envoyerRappelsEcheances", () => {
  it("prévient les admins 7 jours avant, 3 jours avant et le jour même, pas les autres jours", async () => {
    prismaMock.charge.findMany.mockResolvedValue([
      charge("2026-12-21", { id: "a" }), // J-7
      charge("2026-12-17", { id: "b" }), // J-3
      charge("2026-12-14", { id: "c" }), // jour même
      charge("2026-12-19", { id: "d" }), // J-5 : rien
    ]);

    expect(await envoyerRappelsEcheances("2026-12-14")).toBe(3);
    expect(prismaMock.chargeRappel.create.mock.calls.map(([arg]) => arg.data.joursAvant)).toEqual([7, 3, 0]);
    expect(mailMock.sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: "admin@seek.sn", subject: expect.stringContaining("dans 7 jours") }));
  });

  it("n'envoie pas deux fois un rappel déjà enregistré", async () => {
    prismaMock.charge.findMany.mockResolvedValue([charge("2026-12-21")]);
    prismaMock.chargeRappel.create.mockRejectedValue(Object.assign(new Error("unique"), { code: "P2002" }));

    expect(await envoyerRappelsEcheances("2026-12-14")).toBe(0);
    expect(mailMock.sendMail).not.toHaveBeenCalled();
  });

  it("ne rappelle pas le renouvellement d'une charge résiliée avant son échéance", async () => {
    prismaMock.charge.findMany.mockResolvedValue([charge("2026-12-21", { dateFin: jour("2026-12-20") })]);

    expect(await envoyerRappelsEcheances("2026-12-14")).toBe(0);
    expect(prismaMock.chargeRappel.create).not.toHaveBeenCalled();
  });

  it("libère le rappel si aucun e-mail n'est parti, pour le retenter au passage suivant", async () => {
    prismaMock.charge.findMany.mockResolvedValue([charge("2026-12-14")]);
    mailMock.sendMail.mockRejectedValue(new Error("SMTP indisponible"));

    expect(await envoyerRappelsEcheances("2026-12-14")).toBe(0);
    expect(prismaMock.chargeRappel.delete).toHaveBeenCalledWith({ where: { id: "rappel-1" } });
  });
});

describe("avancerEcheancesPassees", () => {
  it("avance une échéance passée à la prochaine, sans toucher aux échéances à venir", async () => {
    prismaMock.charge.findMany.mockResolvedValue([
      charge("2026-11-30", { id: "passee" }),
      charge("2026-12-20", { id: "a-venir" }),
    ]);

    expect(await avancerEcheancesPassees("2026-12-14")).toBe(1);
    expect(prismaMock.charge.update).toHaveBeenCalledWith({ where: { id: "passee" }, data: { prochaineEcheance: jour("2026-12-30") } });
  });
});
