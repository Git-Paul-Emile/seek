import jwt from "jsonwebtoken";
import type { Socket } from "socket.io";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../config/database.js", () => ({ prisma: {} }));

import { identifierAdmin, identifierLocataire, identifierProprietaire } from "./socketAuth.service.js";

const SECRETS = {
  ACCESS_TOKEN_SECRET: "secret-admin-test-0123456789abcdef0123456789",
  OWNER_ACCESS_TOKEN_SECRET: "secret-proprio-test-0123456789abcdef012345",
  LOCATAIRE_ACCESS_TOKEN_SECRET: "secret-locataire-test-0123456789abcdef01",
};

const socketAvec = (cookie: string | undefined, authToken?: string) =>
  ({ request: { headers: { cookie } }, handshake: { auth: authToken ? { token: authToken } : {} } }) as unknown as Socket;

const jeton = (secret: string, sub: string) => jwt.sign({ sub }, secret, { expiresIn: "15m" });

beforeEach(() => {
  for (const [nom, valeur] of Object.entries(SECRETS)) vi.stubEnv(nom, valeur);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("identification des clients temps réel", () => {
  it("reconnaît le propriétaire à partir de son cookie de session", () => {
    const socket = socketAvec(`autre=1; ownerAccessToken=${jeton(SECRETS.OWNER_ACCESS_TOKEN_SECRET, "proprio-1")}`);
    expect(identifierProprietaire(socket)).toBe("proprio-1");
  });

  it("refuse un visiteur sans jeton, même s'il connaît l'identifiant", () => {
    expect(identifierProprietaire(socketAvec(undefined))).toBeNull();
    expect(identifierAdmin(socketAvec("theme=sombre"))).toBeNull();
  });

  it("refuse un jeton signé pour un autre rôle", () => {
    const socket = socketAvec(`accessToken=${jeton(SECRETS.LOCATAIRE_ACCESS_TOKEN_SECRET, "locataire-1")}`);
    expect(identifierAdmin(socket)).toBeNull();
  });

  it("accepte un jeton transmis dans handshake.auth par un client hors navigateur", () => {
    const socket = socketAvec(undefined, jeton(SECRETS.LOCATAIRE_ACCESS_TOKEN_SECRET, "locataire-1"));
    expect(identifierLocataire(socket)).toBe("locataire-1");
  });

  it("refuse un jeton expiré", () => {
    const expire = jwt.sign({ sub: "admin-1", exp: Math.floor(Date.now() / 1000) - 60 }, SECRETS.ACCESS_TOKEN_SECRET);
    expect(identifierAdmin(socketAvec(`accessToken=${expire}`))).toBeNull();
  });
});
