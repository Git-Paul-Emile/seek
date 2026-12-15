import { Router, type Request, type Response } from "express";
import { getPaymentGateway } from "../services/payment/index.js";
import { PaiementNonFinaliseError, traiterEvenementPaiement } from "../services/paiementConfirmation.service.js";
import { traiterEvenementVersement } from "../services/versementLoyer.service.js";
import { signalerErreur } from "../utils/monitoring.js";
import { verificationService } from "../services/verification.service.js";
import { verifierWebhookDidit } from "../services/didit.service.js";

const router = Router();

router.post("/didit", async (req: Request, res: Response): Promise<void> => {
  const rawBody = Buffer.isBuffer(req.body) ? req.body : null;
  const secret = process.env.DIDIT_WEBHOOK_SECRET?.trim();
  if (!secret) {
    res.status(503).json({ status: "fail", message: "Webhook Didit non configuré." });
    return;
  }
  if (!rawBody) {
    res.status(400).json({ status: "fail", message: "Contenu webhook invalide." });
    return;
  }

  const event = verifierWebhookDidit(
    rawBody,
    [req.header("X-Signature-V2"), req.header("X-Signature-V2-Previous")],
    [req.header("X-Signature"), req.header("X-Signature-Previous")],
    req.header("X-Timestamp"),
    secret,
  );
  if (!event) {
    res.status(401).json({ status: "fail", message: "Signature webhook invalide." });
    return;
  }

  try {
    await verificationService.applyDiditWebhook(event);
    res.status(200).json({ status: "success" });
  } catch (error) {
    signalerErreur(error, "didit.webhook_echec");
    // Didit retentera les événements en échec avec une signature fraîche.
    res.status(503).json({ status: "fail", message: "La vérification sera synchronisée à la prochaine livraison." });
  }
});

// L'URL /saspay est celle déclarée dans le tableau de bord du fournisseur : ne pas la renommer.
router.post("/saspay", async (req: Request, res: Response): Promise<void> => {
  const rawBody = Buffer.isBuffer(req.body) ? req.body : null;
  const event = rawBody ? getPaymentGateway().parseWebhook(rawBody, (name) => req.header(name)) : null;
  if (!event) {
    res.status(401).json({ status: "fail", message: "Signature webhook invalide." });
    return;
  }

  try {
    // Les événements des versements (payouts) arrivent sur la même URL que ceux des paiements entrants.
    if (!(await traiterEvenementVersement(event))) await traiterEvenementPaiement(event);
    res.status(200).json({ status: "success" });
  } catch (error) {
    // Un paiement pas encore final est un cas normal : SasPay renverra le webhook.
    if (!(error instanceof PaiementNonFinaliseError)) signalerErreur(error, "paiement.webhook_echec", { paymentId: event.paymentId });
    // Une réponse non-2xx permet au fournisseur de réessayer si la vérification échoue.
    res.status(503).json({ status: "fail", message: "Le paiement sera revérifié à la prochaine livraison du webhook." });
  }
});

export default router;
