import type {
  ActivationAbonnement,
  ActivationMiseEnAvant,
  AnomaliePaiement,
  BienMiseEnAvant,
  CritereTransactionEnAttente,
  MessageInterneLocataire,
  MessageInterneProprietaire,
  NouveauVersementLoyer,
  NouvelleTransactionPaiement,
  PaiementRepository,
  PaiementTransactionScope,
  StatutPaiement,
  TransactionPaiement,
} from "../../repositories/paiement.repository.js";

type EcheanceFake = { id: string; statut: string; reference: string | null; montant?: number };
type BienFake = BienMiseEnAvant & { proprietaireId: string };

/** Persistance des paiements en mémoire, fidèle aux garanties du vrai repository. */
export class FakePaiementRepository implements PaiementRepository {
  readonly transactions = new Map<string, TransactionPaiement>();
  readonly echeances = new Map<string, EcheanceFake>();
  readonly biens = new Map<string, BienFake>();
  readonly messagesProprietaire: MessageInterneProprietaire[] = [];
  readonly messagesLocataire: MessageInterneLocataire[] = [];
  readonly activations: ActivationMiseEnAvant[] = [];
  readonly abonnements: ActivationAbonnement[] = [];
  readonly versements: (NouveauVersementLoyer & { id: string; montant: number })[] = [];
  readonly verrous: Array<string | undefined> = [];
  /** Équivalent de la colonne transactionId : référence du paiement chez le fournisseur. */
  readonly referencesFournisseur = new Map<string, string>();
  private sequence = 0;

  ajouterTransaction(overrides: Partial<TransactionPaiement> = {}): TransactionPaiement {
    this.sequence += 1;
    const transaction: TransactionPaiement = {
      id: `transaction-${this.sequence}`,
      proprietaireId: "proprietaire-1",
      locataireId: "locataire-1",
      bienId: "bien-1",
      bailId: "bail-1",
      echeanceId: "echeance-1",
      type: "PAIEMENT_LOYER",
      statut: "EN_ATTENTE",
      montant: 50000,
      devise: "XOF",
      provider: "FakePay",
      dateInitiation: new Date("2026-12-07T10:00:00Z"),
      metadata: {},
      ...overrides,
    };
    this.transactions.set(transaction.id, transaction);
    return transaction;
  }

  statut(id: string): StatutPaiement | undefined {
    return this.transactions.get(id)?.statut;
  }

  anomalie(id: string): AnomaliePaiement | undefined {
    return this.transactions.get(id)?.metadata.anomalie as AnomaliePaiement | undefined;
  }

  private copie(transaction: TransactionPaiement | undefined): TransactionPaiement | null {
    return transaction ? { ...transaction, metadata: { ...transaction.metadata } } : null;
  }

  private mettreAJour(id: string, changement: Partial<TransactionPaiement>): void {
    const actuelle = this.transactions.get(id);
    if (actuelle) this.transactions.set(id, { ...actuelle, ...changement });
  }

  async trouverParId(id: string) {
    return this.copie(this.transactions.get(id));
  }

  async trouverParPaiementFournisseur(provider: string, paymentId: string) {
    const trouvee = [...this.transactions.values()].find(
      (t) => t.provider === provider && (this.referencesFournisseur.get(t.id) === paymentId || t.metadata.payment_id === paymentId),
    );
    return this.copie(trouvee);
  }

  async listerCandidatsRapprochement(provider: string, depuis: Date, limite: number) {
    return [...this.transactions.values()]
      .filter((t) => t.provider === provider && (t.statut === "EN_ATTENTE" || t.statut === "ECHEC") && t.dateInitiation >= depuis)
      .filter((t) => typeof t.metadata.checkout_session_id === "string")
      .slice(0, limite)
      .map((t) => this.copie(t) as TransactionPaiement);
  }

  async lierPaiement(id: string, paymentId: string) {
    const actuelle = this.transactions.get(id);
    if (actuelle) this.mettreAJour(id, { metadata: { ...actuelle.metadata, payment_id: paymentId } });
  }

  async reserverIntention(verrou: string, critere: CritereTransactionEnAttente, nouvelle: NouvelleTransactionPaiement) {
    // Pas d'await entre la recherche et la création : comme le verrou réel, deux appels concurrents sont sérialisés.
    this.verrous.push(verrou);
    const existante = this.chercherEnAttente(critere);
    if (existante) return { existante };
    return { creee: this.creer(nouvelle) };
  }

  async listerEnAttentePourEcheances(provider: string, echeanceIds: string[]) {
    return [...this.transactions.values()]
      .filter((t) => t.provider === provider && t.statut === "EN_ATTENTE" && t.echeanceId !== null && echeanceIds.includes(t.echeanceId))
      .map((t) => this.copie(t) as TransactionPaiement);
  }

  async noterTentativeEchouee(id: string, tentative: { paymentId: string; date: Date }) {
    const actuelle = this.transactions.get(id);
    if (actuelle) this.mettreAJour(id, { metadata: { ...actuelle.metadata, derniere_tentative_echouee: { payment_id: tentative.paymentId } } });
  }

  private chercherEnAttente(critere: CritereTransactionEnAttente): TransactionPaiement | null {
    const trouvee = [...this.transactions.values()]
      .filter((t) => t.provider === critere.provider && t.statut === "EN_ATTENTE" && critere.types.includes(t.type as never))
      .filter((t) => !critere.echeanceId || t.echeanceId === critere.echeanceId)
      .filter((t) => !critere.locataireId || t.locataireId === critere.locataireId)
      .filter((t) => !critere.bienId || t.bienId === critere.bienId)
      .filter((t) => !critere.proprietaireId || t.proprietaireId === critere.proprietaireId)
      .sort((a, b) => b.dateInitiation.getTime() - a.dateInitiation.getTime())[0];
    return this.copie(trouvee);
  }

  async listerEnAttenteInitieesAvant(provider: string, date: Date, limite: number) {
    return [...this.transactions.values()]
      .filter((t) => t.provider === provider && t.statut === "EN_ATTENTE" && t.dateInitiation < date)
      .slice(0, limite)
      .map((t) => this.copie(t) as TransactionPaiement);
  }

  private creer(nouvelle: NouvelleTransactionPaiement): TransactionPaiement {
    return this.ajouterTransaction({
      proprietaireId: nouvelle.proprietaireId,
      locataireId: nouvelle.locataireId ?? null,
      bienId: nouvelle.bienId ?? null,
      bailId: nouvelle.bailId ?? null,
      echeanceId: nouvelle.echeanceId ?? null,
      type: nouvelle.type,
      montant: nouvelle.montant,
      devise: nouvelle.devise,
      provider: nouvelle.provider,
      metadata: { ...nouvelle.metadata },
      dateInitiation: new Date("2026-12-07T12:00:00Z"),
    });
  }

  async enregistrerSession(id: string, session: { sessionId: string; checkoutUrl: string }) {
    const actuelle = this.transactions.get(id);
    if (!actuelle) return;
    this.mettreAJour(id, { metadata: { ...actuelle.metadata, checkout_session_id: session.sessionId, checkout_url: session.checkoutUrl } });
  }

  async cloturerSiEnAttente(id: string, cloture: { statut: "ECHEC" | "ANNULE"; motif: string; paymentId?: string | null }) {
    const actuelle = this.transactions.get(id);
    if (!actuelle || actuelle.statut !== "EN_ATTENTE") return false;
    if (cloture.paymentId) this.referencesFournisseur.set(id, cloture.paymentId);
    this.mettreAJour(id, { statut: cloture.statut, metadata: { ...actuelle.metadata, motif_cloture: cloture.motif } });
    return true;
  }

  async signalerAnomalie(id: string, anomalie: AnomaliePaiement) {
    const actuelle = this.transactions.get(id);
    if (!actuelle) return;
    this.mettreAJour(id, {
      statut: actuelle.statut === "EN_ATTENTE" ? "ANNULE" : actuelle.statut,
      metadata: { ...actuelle.metadata, anomalie },
    });
  }

  async executerEnTransaction<T>(fn: (scope: PaiementTransactionScope) => Promise<T>, verrou?: string): Promise<T> {
    this.verrous.push(verrou);
    return fn(this.scope());
  }

  private scope(): PaiementTransactionScope {
    return {
      reclamerConfirmation: async (confirmation) => {
        const actuelle = this.transactions.get(confirmation.id);
        if (!actuelle || !confirmation.statutsAcceptes.includes(actuelle.statut)) return false;
        this.referencesFournisseur.set(confirmation.id, confirmation.paymentId);
        this.mettreAJour(confirmation.id, { statut: "CONFIRME", metadata: { ...actuelle.metadata, ...confirmation.metadataAjoutees } });
        return true;
      },
      marquerEcheancePayeeEnLigne: async ({ echeanceId, paymentId }) => {
        const echeance = this.echeances.get(echeanceId);
        if (!echeance || ["PAYE", "ANNULE", "EN_ATTENTE_CONFIRMATION"].includes(echeance.statut)) return false;
        this.echeances.set(echeanceId, { ...echeance, statut: "PAYE", reference: paymentId });
        return true;
      },
      creerMessageProprietaire: async (message) => {
        this.messagesProprietaire.push(message);
      },
      creerMessageLocataire: async (message) => {
        this.messagesLocataire.push(message);
      },
      trouverBienPourMiseEnAvant: async (bienId, proprietaireId) => {
        const bien = this.biens.get(bienId);
        return bien && bien.proprietaireId === proprietaireId ? { id: bien.id, estMisEnAvant: bien.estMisEnAvant, dateFinPromotion: bien.dateFinPromotion } : null;
      },
      compterMisesEnAvantActives: async ({ exclureBienId, date }) =>
        [...this.biens.values()].filter((b) => b.id !== exclureBienId && b.estMisEnAvant && b.dateFinPromotion !== null && b.dateFinPromotion >= date).length,
      activerMiseEnAvant: async (activation) => {
        this.activations.push(activation);
        const bien = this.biens.get(activation.bienId);
        if (bien) this.biens.set(bien.id, { ...bien, estMisEnAvant: true, dateFinPromotion: activation.dateFin });
      },
      finAbonnementEnCours: async ({ proprietaireId, planId, date }) => {
        const fins = this.abonnements
          .filter((a) => a.proprietaireId === proprietaireId && a.planId === planId && a.dateFin > date)
          .map((a) => a.dateFin.getTime());
        return fins.length > 0 ? new Date(Math.max(...fins)) : null;
      },
      activerAbonnement: async (activation) => {
        if (this.abonnements.some((a) => a.transactionId === activation.transactionId)) {
          throw new Error("Abonnement déjà activé pour cette transaction");
        }
        this.abonnements.push(activation);
      },
      creerVersementLoyer: async (versement) => {
        if (this.versements.some((v) => v.transactionId === versement.transactionId)) return null;
        const montant = versement.echeanceIds.reduce((somme, id) => somme + (this.echeances.get(id)?.montant ?? 50000), 0);
        const cree = { ...versement, id: `versement-${this.versements.length + 1}`, montant };
        this.versements.push(cree);
        return { id: cree.id, montant };
      },
      signalerAnomalie: async (id, anomalie) => {
        const actuelle = this.transactions.get(id);
        if (actuelle) this.mettreAJour(id, { metadata: { ...actuelle.metadata, anomalie } });
      },
    };
  }
}
