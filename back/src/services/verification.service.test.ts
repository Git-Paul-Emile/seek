import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  proprietaire: { findUnique: vi.fn(), update: vi.fn() },
  verificationDocuments: { findUnique: vi.fn(), update: vi.fn(), upsert: vi.fn(), findMany: vi.fn() },
  $transaction: vi.fn(),
}));

vi.mock("../config/database.js", () => ({ prisma: prismaMock }));
vi.mock("./socket.service.js", () => ({ emitVerificationSubmitted: vi.fn(async () => undefined) }));
vi.mock("./notification.service.js", () => ({ envoyerNotification: vi.fn(async () => undefined) }));

import { verificationService } from "./verification.service.js";
import { normaliserStatutDidit } from "./didit.service.js";

const fetchMock = vi.fn<typeof fetch>();
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const proprietaireEnAttente = (diditStatus: string) => ({
  id: "proprio-1",
  statutVerification: "PENDING",
  telephone: "+221770000000",
  email: null,
  verification: { id: "verif-1", proprietaireId: "proprio-1", diditSessionId: "sess-1", diditStatus, diditStatusUpdatedAt: null },
});

/** Valeur du statut propriétaire écrite par le dernier appel à proprietaire.update. */
const dernierStatutProprietaire = () => prismaMock.proprietaire.update.mock.calls.at(-1)?.[0]?.data?.statutVerification;

beforeEach(() => {
  vi.stubEnv("DIDIT_API_KEY", "didit_test");
  vi.stubEnv("DIDIT_WORKFLOW_ID", "wf-1");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  prismaMock.proprietaire.findUnique.mockReset();
  prismaMock.proprietaire.update.mockReset();
  prismaMock.verificationDocuments.findUnique.mockReset();
  prismaMock.verificationDocuments.update.mockReset();
  prismaMock.verificationDocuments.upsert.mockReset();
  // Le setup global réinitialise les implémentations après chaque test : on la repose ici.
  prismaMock.$transaction.mockImplementation(async (arg: unknown) =>
    typeof arg === "function" ? (arg as (tx: typeof prismaMock) => Promise<unknown>)(prismaMock) : Promise.all(arg as Promise<unknown>[]),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("normalisation des statuts Didit", () => {
  it("reconnaît un statut quelle que soit sa casse ou son format", () => {
    expect(normaliserStatutDidit("APPROVED")).toBe("Approved");
    expect(normaliserStatutDidit("in_review")).toBe("In Review");
    expect(normaliserStatutDidit("Awaiting User")).toBe("Awaiting User");
    expect(normaliserStatutDidit("inconnu")).toBeNull();
  });
});

describe("reprise d'une vérification Didit", () => {
  it("reprend la session en cours via son lien, sans créer de nouvelle session", async () => {
    prismaMock.proprietaire.findUnique.mockResolvedValue(proprietaireEnAttente("In Progress"));
    fetchMock.mockResolvedValue(
      json(200, { session_id: "sess-1", status: "In Progress", session_url: "https://verify.didit.me/session/abc", expires_at: "2099-01-01T00:00:00Z" }),
    );

    const resultat = await verificationService.startDiditVerification("proprio-1", false);

    expect(resultat.url).toBe("https://verify.didit.me/session/abc");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/v3/session/sess-1/decision/");
    expect(prismaMock.verificationDocuments.upsert).not.toHaveBeenCalled();
  });

  it("crée une nouvelle session quand l'ancienne a expiré, avec l'accord du propriétaire", async () => {
    prismaMock.proprietaire.findUnique.mockResolvedValue(proprietaireEnAttente("Not Started"));
    fetchMock
      .mockResolvedValueOnce(json(200, { session_id: "sess-1", status: "EXPIRED", session_url: "https://verify.didit.me/session/abc" }))
      .mockResolvedValueOnce(json(201, { session_id: "sess-2", url: "https://verify.didit.me/session/def", status: "Not Started" }));

    const resultat = await verificationService.startDiditVerification("proprio-1", true);

    expect(resultat).toMatchObject({ sessionId: "sess-2", url: "https://verify.didit.me/session/def" });
    expect(prismaMock.verificationDocuments.upsert).toHaveBeenCalledTimes(1);
  });

  it("exige l'accord avant de créer une nouvelle session après un abandon", async () => {
    prismaMock.proprietaire.findUnique.mockResolvedValue(proprietaireEnAttente("In Progress"));
    fetchMock.mockResolvedValue(json(200, { session_id: "sess-1", status: "Abandoned" }));

    await expect(verificationService.startDiditVerification("proprio-1", false)).rejects.toMatchObject({ statusCode: 400 });
    expect(dernierStatutProprietaire()).toBe("NOT_VERIFIED");
  });

  it("refuse de relancer pendant l'examen du dossier", async () => {
    prismaMock.proprietaire.findUnique.mockResolvedValue(proprietaireEnAttente("In Review"));

    await expect(verificationService.startDiditVerification("proprio-1", true)).rejects.toMatchObject({ statusCode: 409 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("webhook Didit", () => {
  it("valide le propriétaire même quand Didit envoie le statut en majuscules", async () => {
    prismaMock.verificationDocuments.findUnique.mockResolvedValue({ id: "verif-1", proprietaireId: "proprio-1", diditStatus: "In Review", diditStatusUpdatedAt: null });
    prismaMock.proprietaire.findUnique.mockResolvedValue({ id: "proprio-1", statutVerification: "PENDING", telephone: "+221770000000", email: null });

    await verificationService.applyDiditWebhook({ webhook_type: "status.updated", status: "APPROVED", session_id: "sess-1", vendor_data: "proprio-1", workflow_id: "wf-1" });

    expect(dernierStatutProprietaire()).toBe("VERIFIED");
  });
});
