import type { Socket } from "socket.io";
import { verifyAccessToken } from "./auth.service.js";
import { verifyLocataireAccessToken } from "./locataireAuth.service.js";
import { verifyOwnerAccessToken } from "./owner.service.js";

/**
 * Identification des clients Socket.IO à partir des mêmes jetons que l'API REST :
 * cookies httpOnly de la poignée de main, ou handshake.auth.token pour un client hors navigateur.
 * Une room n'est rejointe que par la personne qu'elle concerne.
 */

const COOKIE_ADMIN = "accessToken";
const COOKIE_PROPRIETAIRE = "ownerAccessToken";
const COOKIE_LOCATAIRE = "locataireAccessToken";

const lireCookies = (entete: string | undefined): Map<string, string> => {
  const cookies = new Map<string, string>();
  for (const morceau of (entete ?? "").split(";")) {
    const separateur = morceau.indexOf("=");
    if (separateur <= 0) continue;
    const nom = morceau.slice(0, separateur).trim();
    const valeur = morceau.slice(separateur + 1).trim();
    try {
      cookies.set(nom, decodeURIComponent(valeur));
    } catch {
      cookies.set(nom, valeur);
    }
  }
  return cookies;
};

const jetonsCandidats = (socket: Socket, nomCookie: string): string[] => {
  const depuisCookie = lireCookies(socket.request.headers.cookie).get(nomCookie);
  const auth: unknown = socket.handshake.auth;
  const depuisAuth =
    typeof auth === "object" && auth !== null && typeof (auth as { token?: unknown }).token === "string"
      ? (auth as { token: string }).token
      : null;
  return [depuisCookie, depuisAuth].filter((jeton): jeton is string => Boolean(jeton));
};

/** Retourne l'identifiant porté par le premier jeton valide, ou null. */
const identifier = (socket: Socket, nomCookie: string, verifier: (jeton: string) => { sub: string }): string | null => {
  for (const jeton of jetonsCandidats(socket, nomCookie)) {
    try {
      return verifier(jeton).sub;
    } catch {
      // Jeton expiré ou d'un autre rôle : on essaie le suivant.
    }
  }
  return null;
};

export const identifierAdmin = (socket: Socket): string | null => identifier(socket, COOKIE_ADMIN, verifyAccessToken);

export const identifierProprietaire = (socket: Socket): string | null =>
  identifier(socket, COOKIE_PROPRIETAIRE, verifyOwnerAccessToken);

export const identifierLocataire = (socket: Socket): string | null =>
  identifier(socket, COOKIE_LOCATAIRE, verifyLocataireAccessToken);
