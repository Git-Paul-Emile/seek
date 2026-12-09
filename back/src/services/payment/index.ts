import type { PaymentGateway } from "./paymentGateway.js";
import { sasPayGateway } from "./sasPayGateway.js";

/** Fournisseur de paiement actif. Un seul aujourd'hui : le choix se fait ici, jamais dans le métier. */
export const getPaymentGateway = (): PaymentGateway => sasPayGateway;

export * from "./paymentGateway.js";
