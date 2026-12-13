import { createHmac, timingSafeEqual } from "node:crypto";
import { AppError } from "../utils/AppError.js";
import { signalerErreur } from "../utils/monitoring.js";

const DIDIT_SESSION_URL = "https://verification.didit.me/v3/session/";
const DIDIT_TIMEOUT_MS = 15_000;
const LONGUEUR_MAX_DETAIL_ERREUR = 500;

/** Statuts de session documentés : https://docs.didit.me/integration/verification-statuses */
export const STATUTS_DIDIT = [
  "Not Started",
  "In Progress",
  "Awaiting User",
  "In Review",
  "Resubmitted",
  "Approved",
  "Declined",
  "Abandoned",
  "Expired",
  "Kyc Expired",
] as const;
export type StatutDidit = (typeof STATUTS_DIDIT)[number];

const STATUTS_DIDIT_PAR_CLE = new Map<string, StatutDidit>(STATUTS_DIDIT.map((statut) => [statut.toLowerCase(), statut]));

/**
 * Ramène un statut Didit à sa forme documentée. Les exemples Didit mélangent "Approved" et "APPROVED" :
 * la casse, les tirets bas et les espaces multiples sont ignorés.
 */
export function normaliserStatutDidit(brut: unknown): StatutDidit | null {
  if (typeof brut !== "string") return null;
  const cle = brut.replace(/_/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  return STATUTS_DIDIT_PAR_CLE.get(cle) ?? null;
}

export interface EtatSessionDidit {
  status: StatutDidit | null;
  /** Lien pour reprendre la session là où l'utilisateur s'est arrêté. */
  sessionUrl: string | null;
  expiresAt: Date | null;
  vendorData: string | null;
}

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
      signal: AbortSignal.timeout(DIDIT_TIMEOUT_MS),
    });
  } catch {
    throw new AppError("Didit est momentanément inaccessible. Réessayez dans quelques instants.", 502);
  }

  if (!response.ok) {
    // La cause (clé invalide, workflow inconnu, crédits épuisés...) part dans les logs et Sentry, pas vers l'utilisateur.
    const detail = (await response.text().catch(() => "")).slice(0, LONGUEUR_MAX_DETAIL_ERREUR);
    signalerErreur(new Error(`Didit a refusé la création de session (HTTP ${response.status})`), "didit.creation_session_echec", {
      httpStatus: response.status,
      detail,
    });
    throw new AppError("Didit n'a pas pu démarrer la vérification. Réessayez dans quelques instants.", 502);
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

/**
 * Lit l'état réel d'une session (GET /v3/session/{sessionId}/decision/).
 * Retourne null si la session est inconnue de Didit.
 */
export async function recupererSessionDidit(sessionId: string): Promise<EtatSessionDidit | null> {
  const apiKey = process.env.DIDIT_API_KEY?.trim();
  if (!apiKey) throw new AppError("La vérification Didit n'est pas configurée sur le serveur", 503);

  let response: Response;
  try {
    response = await fetch(`${DIDIT_SESSION_URL}${encodeURIComponent(sessionId)}/decision/`, {
      method: "GET",
      headers: { "x-api-key": apiKey },
      signal: AbortSignal.timeout(DIDIT_TIMEOUT_MS),
    });
  } catch {
    throw new AppError("Didit est momentanément inaccessible. Réessayez dans quelques instants.", 502);
  }
  if (response.status === 404) return null;
  if (!response.ok) throw new AppError("Didit n'a pas pu fournir l'état de la vérification.", 502);

  let decision: Record<string, unknown>;
  try {
    decision = (await response.json()) as Record<string, unknown>;
  } catch {
    throw new AppError("Didit a renvoyé une réponse invalide", 502);
  }

  const sessionUrl = typeof decision.session_url === "string" ? decision.session_url : null;
  const expiresAt = typeof decision.expires_at === "string" ? new Date(decision.expires_at) : null;
  return {
    status: normaliserStatutDidit(decision.status),
    sessionUrl: sessionUrl && sessionUrl.startsWith("https://") ? sessionUrl : null,
    expiresAt: expiresAt && !Number.isNaN(expiresAt.getTime()) ? expiresAt : null,
    vendorData: typeof decision.vendor_data === "string" ? decision.vendor_data : null,
  };
}
