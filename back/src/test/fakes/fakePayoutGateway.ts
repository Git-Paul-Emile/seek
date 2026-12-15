import type { PayoutGateway, PayoutNetwork, PayoutRequest, PayoutVerification } from "../../services/payment/payoutGateway.js";

/** Prestataire de versements en mémoire : rejoue le même versement pour la même clé, comme le vrai. */
export class FakePayoutGateway implements PayoutGateway {
  readonly providerName = "FakePay";
  configured = true;
  reseaux: PayoutNetwork[] = [
    { code: "wave_sn", name: "Wave" },
    { code: "orange_sn", name: "Orange Money" },
  ];
  readonly requetes: PayoutRequest[] = [];
  readonly verifications = new Map<string, PayoutVerification>();
  private readonly parCle = new Map<string, string>();
  prochaineErreur: Error | null = null;

  isConfigured(): boolean {
    return this.configured;
  }

  async listNetworks(): Promise<PayoutNetwork[]> {
    return this.reseaux;
  }

  async initiatePayout(request: PayoutRequest): Promise<{ payoutId: string }> {
    this.requetes.push(request);
    if (this.prochaineErreur) {
      const erreur = this.prochaineErreur;
      this.prochaineErreur = null;
      throw erreur;
    }
    const existant = this.parCle.get(request.idempotencyKey);
    if (existant) return { payoutId: existant };
    const payoutId = `payout-${this.parCle.size + 1}`;
    this.parCle.set(request.idempotencyKey, payoutId);
    return { payoutId };
  }

  async verifyPayout(payoutId: string): Promise<PayoutVerification> {
    return (
      this.verifications.get(payoutId) ?? {
        status: "PENDING",
        currency: "XOF",
        requestedAmount: null,
        debitedAmount: null,
        netAmount: null,
        feeChargeMode: null,
      }
    );
  }

  verse(payoutId: string, montant: number, frais: number): void {
    this.verifications.set(payoutId, {
      status: "SUCCESS",
      currency: "XOF",
      requestedAmount: `${montant}.00`,
      debitedAmount: `${montant + frais}.00`,
      netAmount: `${montant}.00`,
      feeChargeMode: "ADD_ON",
    });
  }
}
