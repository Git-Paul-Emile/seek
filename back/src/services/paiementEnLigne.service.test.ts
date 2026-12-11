import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../config/database.js", () => ({ prisma: {} }));

import { StatusCodes } from "http-status-codes";
import {
  fermerPaiementsEnLigneEnAttente,
  ouvrirSessionPaiement,
  type DemandeSessionPaiement,
  type DependancesPaiementEnLigne,
} from "./paiementEnLigne.service.js";
import { PaymentProviderError } from "./payment/paymentGateway.js";
import { FakePaymentGateway } from "../test/fakes/fakePaymentGateway.js";
import { FakePaiementRepository } from "../test/fakes/fakePaiementRepository.js";

const MAINTENANT = new Date("2026-12-07T12:00:00Z");
const minutesAvant = (minutes: number) => new Date(MAINTENANT.getTime() - minutes * 60 * 1000);

let gateway: FakePaymentGateway;
let repository: FakePaiementRepository;
let deps: DependancesPaiementEnLigne;

const demandeLoyer = (): DemandeSessionPaiement => ({
  critere: { types: ["PAIEMENT_LOYER"], echeanceId: "echeance-1", locataireId: "locataire-1" },
  transaction: {
    proprietaireId: "proprietaire-1",
    type: "PAIEMENT_LOYER",
    montant: 50000,
    devise: "XOF",
    echeanceId: "echeance-1",
    locataireId: "locataire-1",
    metadata: {},
  },
  checkout: {
    customer: { email: "locataire@test.sn", name: "Awa Diop" },
    description: "Loyer",
    kind: "rent",
    construireReturnUrl: (transactionId) => `https://seek.test/locataire/paiements?paiement=${transactionId}`,
  },
});

const enAttente = (dateInitiation: Date, metadata: Record<string, unknown>) =>
  repository.ajouterTransaction({ dateInitiation, metadata });

beforeEach(() => {
  gateway = new FakePaymentGateway();
  repository = new FakePaiementRepository();
  deps = { gateway, repository, maintenant: () => MAINTENANT };
});

describe("ouverture d'une session de paiement", () => {
  it("crée la transaction puis la session, avec l'URL de retour de la transaction créée", async () => {
    const session = await ouvrirSessionPaiement(demandeLoyer(), deps);

    expect(session.reutilisee).toBe(false);
    expect(session.checkoutUrl).toBe("https://pay.test/session-1");
    expect(gateway.createdRequests[0]?.returnUrl).toBe(`https://seek.test/locataire/paiements?paiement=${session.transactionId}`);
    expect(repository.transactions.get(session.transactionId)?.metadata.checkout_session_id).toBe("session-1");
    expect(gateway.createdRequests[0]?.expiresAt).toEqual(new Date("2026-12-07T12:30:00Z"));
  });

  it("réutilise une session récente encore payable", async () => {
    const existante = enAttente(minutesAvant(10), { checkout_session_id: "session-0", checkout_url: "https://pay.test/session-0" });

    const session = await ouvrirSessionPaiement(demandeLoyer(), deps);

    expect(session).toEqual({ transactionId: existante.id, checkoutUrl: "https://pay.test/session-0", reutilisee: true });
    expect(gateway.createdRequests).toHaveLength(0);
  });

  it("ferme une session périmée chez le fournisseur avant d'en ouvrir une nouvelle", async () => {
    const perimee = enAttente(minutesAvant(25), { checkout_session_id: "session-0", checkout_url: "https://pay.test/session-0" });

    const session = await ouvrirSessionPaiement(demandeLoyer(), deps);

    expect(gateway.cancelledSessions).toEqual(["session-0"]);
    expect(repository.statut(perimee.id)).toBe("ANNULE");
    expect(session.transactionId).not.toBe(perimee.id);
  });

  it("refuse une nouvelle session quand le fournisseur refuse de fermer l'ancienne", async () => {
    const perimee = enAttente(minutesAvant(25), { checkout_session_id: "session-0", checkout_url: "https://pay.test/session-0" });
    gateway.cancellations.set("session-0", "REFUSED");

    await expect(ouvrirSessionPaiement(demandeLoyer(), deps)).rejects.toMatchObject({ statusCode: StatusCodes.CONFLICT });
    expect(repository.statut(perimee.id)).toBe("EN_ATTENTE");
    expect(gateway.createdRequests).toHaveLength(0);
  });

  it("débloque une transaction restée sans session après une interruption", async () => {
    const bloquee = enAttente(minutesAvant(5), {});

    await ouvrirSessionPaiement(demandeLoyer(), deps);

    expect(repository.statut(bloquee.id)).toBe("ANNULE");
  });

  it("attend quand une création de session est encore en cours", async () => {
    enAttente(minutesAvant(1), {});

    await expect(ouvrirSessionPaiement(demandeLoyer(), deps)).rejects.toMatchObject({ statusCode: StatusCodes.CONFLICT });
  });

  it("marque en échec quand le fournisseur refuse explicitement la création", async () => {
    gateway.nextSession = new PaymentProviderError("refus", StatusCodes.UNPROCESSABLE_ENTITY, "NOT_CREATED");

    await expect(ouvrirSessionPaiement(demandeLoyer(), deps)).rejects.toBeInstanceOf(PaymentProviderError);
    expect([...repository.transactions.values()][0]?.statut).toBe("ECHEC");
  });

  it("n'affirme pas d'échec quand la création est incertaine (timeout)", async () => {
    gateway.nextSession = new PaymentProviderError("timeout", StatusCodes.BAD_GATEWAY, "UNCERTAIN");

    await expect(ouvrirSessionPaiement(demandeLoyer(), deps)).rejects.toBeInstanceOf(PaymentProviderError);
    const transaction = [...repository.transactions.values()][0];
    expect(transaction?.statut).toBe("ANNULE");
    expect(transaction?.metadata.motif_cloture).toBe("creation_incertaine");
  });

  it("refuse tout paiement quand le fournisseur n'est pas configuré", async () => {
    gateway.configured = false;

    await expect(ouvrirSessionPaiement(demandeLoyer(), deps)).rejects.toMatchObject({ statusCode: StatusCodes.SERVICE_UNAVAILABLE });
    expect(repository.transactions.size).toBe(0);
  });
});

describe("demandes concurrentes et espèces", () => {
  it("ne crée qu'une session quand deux demandes arrivent en même temps (double clic, deux onglets)", async () => {
    const resultats = await Promise.allSettled([ouvrirSessionPaiement(demandeLoyer(), deps), ouvrirSessionPaiement(demandeLoyer(), deps)]);

    expect(resultats.filter((resultat) => resultat.status === "fulfilled")).toHaveLength(1);
    expect(gateway.createdRequests).toHaveLength(1);
    expect(repository.transactions.size).toBe(1);
  });

  it("ferme la page de paiement en ligne avant un règlement en espèces", async () => {
    const ouverte = enAttente(minutesAvant(5), { checkout_session_id: "session-0", checkout_url: "https://pay.test/session-0" });

    await fermerPaiementsEnLigneEnAttente(["echeance-1"], deps);

    expect(gateway.cancelledSessions).toEqual(["session-0"]);
    expect(repository.statut(ouverte.id)).toBe("ANNULE");
  });

  it("refuse les espèces si la page de paiement en ligne a peut-être déjà été payée", async () => {
    const ouverte = enAttente(minutesAvant(5), { checkout_session_id: "session-0", checkout_url: "https://pay.test/session-0" });
    gateway.cancellations.set("session-0", "REFUSED");

    await expect(fermerPaiementsEnLigneEnAttente(["echeance-1"], deps)).rejects.toMatchObject({ statusCode: StatusCodes.CONFLICT });
    expect(repository.statut(ouverte.id)).toBe("EN_ATTENTE");
  });
});
