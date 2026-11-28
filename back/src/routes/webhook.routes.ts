import { Router, type Request, type Response } from "express";
import { isValidSasPayWebhook } from "../services/sasPay.service.js";
import { traiterWebhookSasPay } from "../services/sasPayWebhook.service.js";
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
  } catch {
    // Didit retentera les événements en échec avec une signature fraîche.
    res.status(503).json({ status: "fail", message: "La vérification sera synchronisée à la prochaine livraison." });
  }
});

router.post("/saspay", async (req: Request, res: Response): Promise<void> => {
  const rawBody = Buffer.isBuffer(req.body) ? req.body : null;
  const secret = process.env.SASPAY_WEBHOOK_SECRET?.trim();
  const signature = req.header("X-Webhook-Signature");
  const timestamp = req.header("X-Webhook-Timestamp");

  if (!rawBody || !secret || !isValidSasPayWebhook(rawBody, signature, timestamp, secret)) {
    res.status(401).json({ status: "fail", message: "Signature webhook invalide." });
    return;
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody.toString("utf8")) as unknown;
  } catch {
    res.status(400).json({ status: "fail", message: "Contenu webhook invalide." });
    return;
  }

  try {
    await traiterWebhookSasPay(body);
    res.status(200).json({ status: "success" });
  } catch {
    // Une réponse non-2xx permet au fournisseur de réessayer si la vérification échoue.
    res.status(503).json({ status: "fail", message: "Le paiement sera revérifié à la prochaine livraison du webhook." });
  }
});

export default router;
