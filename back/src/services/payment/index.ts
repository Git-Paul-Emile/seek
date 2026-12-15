import type { PaymentGateway } from "./paymentGateway.js";
import type { PayoutGateway } from "./payoutGateway.js";
import { sasPayGateway, sasPayPayoutGateway } from "./sasPayGateway.js";

/** Fournisseur de paiement actif. Un seul aujourd'hui : le choix se fait ici, jamais dans le métier. */
export const getPaymentGateway = (): PaymentGateway => sasPayGateway;

/** Fournisseur des versements vers les propriétaires. */
export const getPayoutGateway = (): PayoutGateway => sasPayPayoutGateway;

export * from "./paymentGateway.js";
export * from "./payoutGateway.js";
