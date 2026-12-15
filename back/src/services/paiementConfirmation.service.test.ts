import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../config/database.js", () => ({ prisma: {} }));
vi.mock("./socket.service.js", () => ({ emitTransactionStatus: vi.fn(), emitBadgeUpdate: vi.fn(async () => undefined) }));

import {
  controlerMontant,
  PaiementNonFinaliseError,
  reconcilierSessionsEnAttente,
  traiterEvenementPaiement,
  versCentimes,
  type DependancesConfirmationPaiement,
  type StatutNotifie,
} from "./paiementConfirmation.service.js";
import type { PaymentEvent } from "./payment/paymentGateway.js";
import type { TransactionPaiement } from "../repositories/paiement.repository.js";
import { FakePaymentGateway } from "../test/fakes/fakePaymentGateway.js";
import { FakePaiementRepository } from "../test/fakes/fakePaiementRepository.js";
import { MAX_PLACES_MISE_EN_AVANT } from "../types/premium.types.js";

const MAINTENANT = new Date("2026-12-07T12:00:00Z");
const minutesAvant = (minutes: number) => new Date(MAINTENANT.getTime() - minutes * 60 * 1000);

let gateway: FakePaymentGateway;
let repository: FakePaiementRepository;
let notifications: Array<{ id: string; statut: StatutNotifie }>;
let quittances: string[];
let versementsDeclenches: string[];
let deps: DependancesConfirmationPaiement;

const succes = (paymentId = "pay-1"): PaymentEvent => ({ type: "PAYMENT_SUCCEEDED", paymentId });
const echec = (paymentId = "pay-1"): PaymentEvent => ({ type: "PAYMENT_FAILED", paymentId });

/** Transaction dont la session a déjà été rattachée au paiement pay-1. */
const transactionLiee = (overrides: Partial<TransactionPaiement> = {}) =>
  repository.ajouterTransaction({ ...overrides, metadata: { payment_id: "pay-1", ...overrides.metadata } });

beforeEach(() => {
  gateway = new FakePaymentGateway();
  repository = new FakePaiementRepository();
  notifications = [];
  quittances = [];
  versementsDeclenches = [];
  deps = {
    gateway,
    repository,
    maintenant: () => MAINTENANT,
    notifierStatut: (transaction, statut) => notifications.push({ id: transaction.id, statut }),
    genererQuittance: async (echeanceId) => {
      quittances.push(echeanceId);
    },
    declencherVersement: async (versementId) => {
      versementsDeclenches.push(versementId);
    },
  };
  repository.echeances.set("echeance-1", { id: "echeance-1", statut: "EN_ATTENTE", reference: null });
});

describe("confirmation d'un paiement de loyer", () => {
  it("solde l'échéance, génère la quittance et prévient les deux parties quand le paiement est vérifié", async () => {
    const transaction = transactionLiee();
    gateway.paiementReussi("pay-1", "50000.00");

    await traiterEvenementPaiement(succes(), deps);

    expect(repository.statut(transaction.id)).toBe("CONFIRME");
    expect(repository.echeances.get("echeance-1")?.statut).toBe("PAYE");
    expect(repository.messagesProprietaire).toHaveLength(1);
    expect(repository.messagesLocataire).toHaveLength(1);
    expect(notifications).toEqual([{ id: transaction.id, statut: "CONFIRME" }]);
    expect(quittances).toEqual(["echeance-1"]);
  });

  it("rattache le paiement à sa transaction en interrogeant le statut des sessions récentes", async () => {
    const autre = repository.ajouterTransaction({ echeanceId: "echeance-2", metadata: { checkout_session_id: "cs-autre" } });
    const transaction = repository.ajouterTransaction({ metadata: { checkout_session_id: "cs-1" } });
    gateway.sessionStatuses.set("cs-autre", { state: "PENDING", paymentId: null });
    gateway.sessionStatuses.set("cs-1", { state: "PAID", paymentId: "pay-9" });
    gateway.paiementReussi("pay-9", "50000.00");

    await traiterEvenementPaiement(succes("pay-9"), deps);

    expect(repository.statut(transaction.id)).toBe("CONFIRME");
    expect(repository.statut(autre.id)).toBe("EN_ATTENTE");
  });

  it("demande un nouvel envoi quand un succès ne correspond encore à aucune session", async () => {
    repository.ajouterTransaction({ metadata: { checkout_session_id: "cs-1" } });
    gateway.paiementReussi("pay-9", "50000.00");

    await expect(traiterEvenementPaiement(succes("pay-9"), deps)).rejects.toBeInstanceOf(PaiementNonFinaliseError);
  });

  it("crédite un paiement réussi sur une transaction déjà marquée en échec (nouvel essai)", async () => {
    const transaction = transactionLiee({ statut: "ECHEC" });
    gateway.paiementReussi("pay-1", "50000.00");

    await traiterEvenementPaiement(succes(), deps);

    expect(repository.statut(transaction.id)).toBe("CONFIRME");
  });

  it("ne livre qu'une fois quand le même webhook arrive deux fois", async () => {
    transactionLiee();
    gateway.paiementReussi("pay-1", "50000.00");

    await traiterEvenementPaiement(succes(), deps);
    await traiterEvenementPaiement(succes(), deps);

    expect(repository.messagesProprietaire).toHaveLength(1);
    expect(notifications).toHaveLength(1);
  });

  it("signale un double paiement quand l'échéance est déjà soldée", async () => {
    repository.echeances.set("echeance-1", { id: "echeance-1", statut: "PAYE", reference: "especes" });
    const transaction = transactionLiee();
    gateway.paiementReussi("pay-1", "50000.00");

    await traiterEvenementPaiement(succes(), deps);

    expect(repository.statut(transaction.id)).toBe("CONFIRME");
    expect(repository.anomalie(transaction.id)?.code).toBe("ECHEANCE_DEJA_SOLDEE");
    expect(repository.echeances.get("echeance-1")?.statut).toBe("PAYE");
    expect(repository.messagesProprietaire[0]?.corps).toContain("l'équipe Seek s'occupe de le rembourser");
    expect(repository.messagesLocataire).toHaveLength(1);
  });
});

describe("paiement de plusieurs mois en une fois", () => {
  it("solde toutes les échéances payées et génère une quittance par mois", async () => {
    repository.echeances.set("echeance-2", { id: "echeance-2", statut: "EN_RETARD", reference: null });
    const transaction = transactionLiee({ montant: 100000, metadata: { echeance_ids: ["echeance-1", "echeance-2"] } });
    gateway.paiementReussi("pay-1", "100000.00");

    await traiterEvenementPaiement(succes(), deps);

    expect(repository.statut(transaction.id)).toBe("CONFIRME");
    expect(repository.echeances.get("echeance-1")?.statut).toBe("PAYE");
    expect(repository.echeances.get("echeance-2")?.statut).toBe("PAYE");
    expect(repository.anomalie(transaction.id)).toBeUndefined();
    expect(repository.messagesProprietaire[0]?.corps).toContain("2 loyers");
    expect(quittances).toEqual(["echeance-1", "echeance-2"]);
  });

  it("crédite les mois encore dus et signale ceux déjà réglés entre-temps", async () => {
    repository.echeances.set("echeance-2", { id: "echeance-2", statut: "PAYE", reference: "especes" });
    const transaction = transactionLiee({ montant: 100000, metadata: { echeance_ids: ["echeance-1", "echeance-2"] } });
    gateway.paiementReussi("pay-1", "100000.00");

    await traiterEvenementPaiement(succes(), deps);

    expect(repository.echeances.get("echeance-1")?.statut).toBe("PAYE");
    expect(repository.echeances.get("echeance-2")?.statut).toBe("PAYE");
    expect(repository.anomalie(transaction.id)?.detail).toContain("1 échéance(s) sur 2");
    expect(quittances).toEqual(["echeance-1"]);
  });
});

describe("doubles paiements et essais refusés", () => {
  it("signale un double paiement quand l'échéance est déjà réglée en attente de confirmation", async () => {
    repository.echeances.set("echeance-1", { id: "echeance-1", statut: "EN_ATTENTE_CONFIRMATION", reference: "pay-0" });
    const transaction = transactionLiee();
    gateway.paiementReussi("pay-1", "50000.00");

    await traiterEvenementPaiement(succes(), deps);

    expect(repository.anomalie(transaction.id)?.code).toBe("ECHEANCE_DEJA_SOLDEE");
    expect(repository.echeances.get("echeance-1")?.reference).toBe("pay-0");
  });

  it("garde la transaction ouverte après un essai refusé si la page de paiement reste payable", async () => {
    const transaction = transactionLiee({ metadata: { checkout_session_id: "cs-1" } });
    gateway.sessionStatuses.set("cs-1", { state: "PENDING", paymentId: "pay-1" });

    await traiterEvenementPaiement(echec(), deps);

    expect(repository.statut(transaction.id)).toBe("EN_ATTENTE");
    expect(repository.transactions.get(transaction.id)?.metadata.derniere_tentative_echouee).toEqual({ payment_id: "pay-1" });
    expect(notifications).toHaveLength(0);
  });

  it("clôt la transaction en échec quand la page de paiement est terminée", async () => {
    const transaction = transactionLiee({ metadata: { checkout_session_id: "cs-1" } });
    gateway.sessionStatuses.set("cs-1", { state: "EXPIRED", paymentId: "pay-1" });

    await traiterEvenementPaiement(echec(), deps);

    expect(repository.statut(transaction.id)).toBe("ECHEC");
  });

  it("confirme quand un autre essai a payé la session entre-temps", async () => {
    const transaction = transactionLiee({ metadata: { checkout_session_id: "cs-1" } });
    gateway.sessionStatuses.set("cs-1", { state: "PAID", paymentId: "pay-2" });
    gateway.paiementReussi("pay-2", "50000.00");

    await traiterEvenementPaiement(echec(), deps);

    expect(repository.statut(transaction.id)).toBe("CONFIRME");
  });
});

describe("contrôles avant de créditer", () => {
  it("refuse un paiement dont le montant demandé est inférieur au montant attendu", async () => {
    const transaction = transactionLiee();
    gateway.paiementReussi("pay-1", "100.00");

    await traiterEvenementPaiement(succes(), deps);

    expect(repository.statut(transaction.id)).toBe("ANNULE");
    expect(repository.anomalie(transaction.id)?.code).toBe("MONTANT_INCOHERENT");
    expect(repository.echeances.get("echeance-1")?.statut).toBe("EN_ATTENTE");
  });

  it("refuse un paiement dans une autre devise", async () => {
    const transaction = transactionLiee();
    gateway.paiementReussi("pay-1", "50000.00", { currency: "EUR" });

    await traiterEvenementPaiement(succes(), deps);

    expect(repository.anomalie(transaction.id)?.code).toBe("DEVISE_INCOHERENTE");
    expect(repository.statut(transaction.id)).not.toBe("CONFIRME");
  });

  it("demande un nouvel envoi quand le paiement n'est pas encore final", async () => {
    const transaction = transactionLiee();
    gateway.verifications.set("pay-1", { status: "PENDING", currency: null, requestedAmount: null, chargedAmount: null, netAmount: null });

    await expect(traiterEvenementPaiement(succes(), deps)).rejects.toBeInstanceOf(PaiementNonFinaliseError);
    expect(repository.statut(transaction.id)).toBe("EN_ATTENTE");
  });

  it("passe en échec sur un événement d'échec, sans écraser un paiement confirmé", async () => {
    const enAttente = transactionLiee();
    const confirmee = repository.ajouterTransaction({ statut: "CONFIRME", echeanceId: "echeance-2", metadata: { payment_id: "pay-2" } });

    await traiterEvenementPaiement(echec("pay-1"), deps);
    await traiterEvenementPaiement(echec("pay-2"), deps);

    expect(repository.statut(enAttente.id)).toBe("ECHEC");
    expect(repository.statut(confirmee.id)).toBe("CONFIRME");
    expect(notifications).toEqual([{ id: enAttente.id, statut: "ECHEC" }]);
  });

  it("ignore un paiement d'une transaction d'un autre fournisseur", async () => {
    const transaction = transactionLiee({ provider: "AutrePay" });
    gateway.paiementReussi("pay-1", "50000.00");

    await expect(traiterEvenementPaiement(succes(), deps)).rejects.toBeInstanceOf(PaiementNonFinaliseError);
    expect(repository.statut(transaction.id)).toBe("EN_ATTENTE");
  });
});

describe("confirmation d'une mise en avant", () => {
  const metadataFormule = { payment_id: "pay-1", formule_id: "boost-7", formule_nom: "Boost 7 jours", duree_jours: 7 };
  const miseEnAvant = () =>
    repository.ajouterTransaction({ type: "PAIEMENT_PREMIUM", echeanceId: null, locataireId: null, montant: 5000, metadata: metadataFormule });

  it("active la mise en avant sous verrou quand une place est libre", async () => {
    repository.biens.set("bien-1", { id: "bien-1", proprietaireId: "proprietaire-1", estMisEnAvant: false, dateFinPromotion: null });
    miseEnAvant();
    gateway.paiementReussi("pay-1", "5000.00");

    await traiterEvenementPaiement(succes(), deps);

    expect(repository.activations).toHaveLength(1);
    expect(repository.activations[0]?.dateFin).toEqual(new Date("2026-12-14T12:00:00Z"));
    expect(repository.verrous).toEqual(["mise-en-avant:places"]);
  });

  it("signale et prévient le propriétaire quand toutes les places ont été prises pendant le paiement", async () => {
    repository.biens.set("bien-1", { id: "bien-1", proprietaireId: "proprietaire-1", estMisEnAvant: false, dateFinPromotion: null });
    for (let index = 0; index < MAX_PLACES_MISE_EN_AVANT; index += 1) {
      repository.biens.set(`autre-${index}`, { id: `autre-${index}`, proprietaireId: "autre", estMisEnAvant: true, dateFinPromotion: new Date("2026-12-20T00:00:00Z") });
    }
    const transaction = miseEnAvant();
    gateway.paiementReussi("pay-1", "5000.00");

    await traiterEvenementPaiement(succes(), deps);

    expect(repository.activations).toHaveLength(0);
    expect(repository.statut(transaction.id)).toBe("CONFIRME");
    expect(repository.anomalie(transaction.id)?.code).toBe("AUCUNE_PLACE_DISPONIBLE");
    expect(repository.messagesProprietaire[0]?.titre).toBe("Mise en avant payée mais non activée");
  });

  it("signale une annonce disparue au lieu de s'arrêter sans rien dire", async () => {
    const transaction = miseEnAvant();
    gateway.paiementReussi("pay-1", "5000.00");

    await traiterEvenementPaiement(succes(), deps);

    expect(repository.anomalie(transaction.id)?.code).toBe("ANNONCE_INTROUVABLE");
    expect(repository.messagesProprietaire).toHaveLength(1);
  });
});

describe("réconciliation des sessions en attente", () => {
  it("confirme une session payée dont le webhook n'est jamais arrivé", async () => {
    const transaction = repository.ajouterTransaction({ dateInitiation: minutesAvant(10), metadata: { checkout_session_id: "cs-1" } });
    gateway.sessionStatuses.set("cs-1", { state: "PAID", paymentId: "pay-1" });
    gateway.paiementReussi("pay-1", "50000.00");

    const bilan = await reconcilierSessionsEnAttente(deps);

    expect(bilan).toEqual({ confirmees: 1, annulees: 0, erreurs: 0 });
    expect(repository.statut(transaction.id)).toBe("CONFIRME");
  });

  it("libère les transactions dont la session a expiré", async () => {
    const transaction = repository.ajouterTransaction({ dateInitiation: minutesAvant(40), metadata: { checkout_session_id: "cs-1" } });
    gateway.sessionStatuses.set("cs-1", { state: "EXPIRED", paymentId: null });

    const bilan = await reconcilierSessionsEnAttente(deps);

    expect(bilan.annulees).toBe(1);
    expect(repository.statut(transaction.id)).toBe("ANNULE");
  });

  it("ferme une session ouverte depuis plus de 24 h, sauf si le fournisseur refuse", async () => {
    const fermee = repository.ajouterTransaction({ dateInitiation: minutesAvant(25 * 60), metadata: { checkout_session_id: "cs-a" } });
    const refusee = repository.ajouterTransaction({ dateInitiation: minutesAvant(25 * 60), echeanceId: "echeance-2", metadata: { checkout_session_id: "cs-b" } });
    gateway.cancellations.set("cs-b", "REFUSED");

    await reconcilierSessionsEnAttente(deps);

    expect(repository.statut(fermee.id)).toBe("ANNULE");
    expect(repository.statut(refusee.id)).toBe("EN_ATTENTE");
  });

  it("laisse au webhook le temps d'arriver pour une session toute récente", async () => {
    const transaction = repository.ajouterTransaction({ dateInitiation: minutesAvant(1), metadata: { checkout_session_id: "cs-1" } });
    gateway.sessionStatuses.set("cs-1", { state: "EXPIRED", paymentId: null });

    await reconcilierSessionsEnAttente(deps);

    expect(repository.statut(transaction.id)).toBe("EN_ATTENTE");
  });
});

describe("contrôle du montant", () => {
  const verification = { status: "SUCCESS" as const, currency: "XOF", requestedAmount: "50000.00", chargedAmount: "50750.00", netAmount: "50000.00" };

  it("convertit les chaînes décimales en centimes et rejette les formats invalides", () => {
    expect(versCentimes("2500.5")).toBe(250050);
    expect(versCentimes("2500")).toBe(250000);
    expect(versCentimes("25,00")).toBeNull();
    expect(versCentimes(null)).toBeNull();
  });

  it("accepte le montant demandé quel que soit le mode de frais appliqué", () => {
    expect(controlerMontant({ montant: 50000, devise: "XOF" }, verification)).toBeNull();
    expect(controlerMontant({ montant: 50000, devise: "XOF" }, { ...verification, chargedAmount: "50000.00", netAmount: "49250.00" })).toBeNull();
  });

  it("refuse de créditer sans montant demandé lisible", () => {
    expect(controlerMontant({ montant: 50000, devise: "XOF" }, { ...verification, requestedAmount: null })?.code).toBe("MONTANT_NON_VERIFIABLE");
  });
});

describe("quittance après paiement", () => {
  it("garde le paiement confirmé même si la génération de la quittance échoue", async () => {
    const transaction = transactionLiee();
    gateway.paiementReussi("pay-1", "50000.00");
    deps.genererQuittance = async () => {
      throw new Error("Cloudinary indisponible");
    };

    await traiterEvenementPaiement(succes(), deps);

    expect(repository.statut(transaction.id)).toBe("CONFIRME");
    expect(repository.echeances.get("echeance-1")?.statut).toBe("PAYE");
  });
});

describe("confirmation d'un abonnement", () => {
  const metadataPlan = { payment_id: "pay-1", plan_id: "plan-pro", plan_nom: "Pro", duree_jours: 30, quota_annonces: 15 };
  const abonnement = (metadata: Record<string, unknown> = metadataPlan) =>
    repository.ajouterTransaction({ type: "ABONNEMENT", bienId: null, bailId: null, echeanceId: null, locataireId: null, montant: 10000, metadata });

  it("active l'abonnement pour la durée du plan et prévient le propriétaire", async () => {
    const transaction = abonnement();
    gateway.paiementReussi("pay-1", "10000.00");

    await traiterEvenementPaiement(succes(), deps);

    expect(repository.statut(transaction.id)).toBe("CONFIRME");
    expect(repository.abonnements).toEqual([
      expect.objectContaining({
        proprietaireId: "proprietaire-1",
        transactionId: transaction.id,
        planNom: "Pro",
        quotaAnnonces: 15,
        prix: 10000,
        dateDebut: MAINTENANT,
        dateFin: new Date("2027-01-06T12:00:00Z"),
      }),
    ]);
    expect(repository.messagesProprietaire.at(-1)?.titre).toBe("Abonnement activé");
  });

  it("prolonge un abonnement du même plan encore en cours au lieu de le superposer", async () => {
    repository.abonnements.push({
      proprietaireId: "proprietaire-1",
      transactionId: "ancienne",
      planId: "plan-pro",
      planNom: "Pro",
      quotaAnnonces: 15,
      prix: 10000,
      dateDebut: new Date("2026-11-20T00:00:00Z"),
      dateFin: new Date("2026-12-20T00:00:00Z"),
    });
    abonnement();
    gateway.paiementReussi("pay-1", "10000.00");

    await traiterEvenementPaiement(succes(), deps);

    expect(repository.abonnements.at(-1)).toMatchObject({ dateDebut: new Date("2026-12-20T00:00:00Z"), dateFin: new Date("2027-01-19T00:00:00Z") });
  });

  it("n'active rien et signale une anomalie si le plan manque dans la transaction", async () => {
    const transaction = abonnement({ payment_id: "pay-1" });
    gateway.paiementReussi("pay-1", "10000.00");

    await traiterEvenementPaiement(succes(), deps);

    expect(repository.abonnements).toHaveLength(0);
    expect(repository.anomalie(transaction.id)?.code).toBe("METADONNEES_INVALIDES");
  });
});

describe("versement du loyer au propriétaire", () => {
  it("prépare le versement du montant des échéances soldées et le déclenche après la confirmation", async () => {
    repository.echeances.set("echeance-1", { id: "echeance-1", statut: "EN_ATTENTE", reference: null, montant: 75_000 });
    const transaction = transactionLiee();
    gateway.paiementReussi("pay-1", "50000.00");

    await traiterEvenementPaiement(succes(), deps);

    expect(repository.versements).toEqual([
      expect.objectContaining({ transactionId: transaction.id, proprietaireId: "proprietaire-1", echeanceIds: ["echeance-1"], montant: 75_000 }),
    ]);
    expect(versementsDeclenches).toEqual([repository.versements[0]!.id]);
  });

  it("ne verse rien pour une échéance déjà soldée : le paiement en double reste chez Seek pour être remboursé", async () => {
    repository.echeances.set("echeance-1", { id: "echeance-1", statut: "PAYE", reference: "ancien" });
    transactionLiee();
    gateway.paiementReussi("pay-1", "50000.00");

    await traiterEvenementPaiement(succes(), deps);

    expect(repository.versements).toHaveLength(0);
    expect(versementsDeclenches).toHaveLength(0);
  });

  it("ne crée pas un second versement si le même paiement est confirmé deux fois", async () => {
    transactionLiee();
    gateway.paiementReussi("pay-1", "50000.00");

    await traiterEvenementPaiement(succes(), deps);
    await traiterEvenementPaiement(succes(), deps);

    expect(repository.versements).toHaveLength(1);
  });
});
