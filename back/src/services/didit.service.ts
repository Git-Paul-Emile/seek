import { createHmac, timingSafeEqual } from "node:crypto";
import { AppError } from "../utils/AppError.js";

const DIDIT_SESSION_URL = "https://verification.didit.me/v3/session/";

export interface DiditSessionResponse {
  session_id: string;
  url: string;
  status: string;
}

export interface DiditWebhookEvent {
  webhook_type?: string;
  status?: string;
  session_id?: string;
  workflow_id?: string;
  vendor_data?: string;
  created_at?: number;
}

export async function createDiditSession(vendorData: string, callback: string): Promise<DiditSessionResponse> {
  const apiKey = process.env.DIDIT_API_KEY?.trim();
  const workflowId = process.env.DIDIT_WORKFLOW_ID?.trim();

  if (!apiKey || !workflowId) {
    throw new AppError("La vérification Didit n'est pas configurée sur le serveur", 503);
  }

  let response: Response;
  try {
    response = await fetch(DIDIT_SESSION_URL, {
      method: "POST",
      headers: { "x-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ workflow_id: workflowId, vendor_data: vendorData, callback, callback_method: "both", language: "fr" }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new AppError("Didit est momentanément inaccessible. Réessayez dans quelques instants.", 502);
  }

  if (!response.ok) {
    throw new AppError("Didit n'a pas pu démarrer la vérification. Vérifiez la configuration du workflow.", 502);
  }

  let session: Partial<DiditSessionResponse>;
  try {
    session = (await response.json()) as Partial<DiditSessionResponse>;
  } catch {
    throw new AppError("Didit a renvoyé une réponse invalide", 502);
  }

  if (typeof session.session_id !== "string" || typeof session.url !== "string" || typeof session.status !== "string") {
    throw new AppError("Didit a renvoyé une session incomplète", 502);
  }

  try {
    if (new URL(session.url).protocol !== "https:") throw new Error("Invalid Didit URL protocol");
  } catch {
    throw new AppError("Didit a renvoyé une URL de vérification invalide", 502);
  }

  return { session_id: session.session_id, url: session.url, status: session.status };
}

function trierRecursivement(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(trierRecursivement);
  if (value !== null && typeof value === "object") {
    const sorted: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    for (const key of Object.keys(value).sort()) {
      sorted[key] = trierRecursivement((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

function signatureEgale(expectedHex: string, suppliedHex: string | undefined): boolean {
  if (!suppliedHex || !/^[a-f0-9]{64}$/i.test(suppliedHex)) return false;
  const expected = Buffer.from(expectedHex, "hex");
  const supplied = Buffer.from(suppliedHex, "hex");
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

export function verifierWebhookDidit(
  rawBody: Buffer,
  signaturesV2: Array<string | undefined>,
  signaturesRaw: Array<string | undefined>,
  timestamp: string | undefined,
  secret: string,
): DiditWebhookEvent | null {
  if (!timestamp || !/^\d{10}$/.test(timestamp)) return null;
  const epoch = Number(timestamp);
  if (Math.abs(Math.floor(Date.now() / 1000) - epoch) > 300) return null;

  let event: DiditWebhookEvent;
  try {
    event = JSON.parse(rawBody.toString("utf8")) as DiditWebhookEvent;
  } catch {
    return null;
  }

  const canonical = JSON.stringify(trierRecursivement(event));
  const expectedV2 = createHmac("sha256", secret).update(canonical, "utf8").digest("hex");
  const expectedRaw = createHmac("sha256", secret).update(rawBody).digest("hex");

  if (!signaturesV2.some((signature) => signatureEgale(expectedV2, signature))
    && !signaturesRaw.some((signature) => signatureEgale(expectedRaw, signature))) return null;
  return event;
}
