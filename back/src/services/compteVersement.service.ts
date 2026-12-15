import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { StatusCodes } from "http-status-codes";
import { prisma } from "../config/database.js";
import { AppError } from "../utils/AppError.js";
import { signalerErreur } from "../utils/monitoring.js";
import { getPayoutGateway, type PayoutNetwork } from "./payment/index.js";
import { sendSms } from "./sms.service.js";
import { numeroMasque, relancerVersementsProprietaire } from "./versementLoyer.service.js";

// Numéro Mobile Money où le propriétaire reçoit ses loyers. Il n'est enregistré qu'après la saisie
// du code reçu par SMS sur ce numéro. Le code n'est jamais stocké en clair : seule son empreinte l'est.

const PAYS = () => (process.env.SASPAY_COUNTRY?.trim() || "SN").toUpperCase();
const DUREE_CODE_MS = 10 * 60 * 1000;
const DELAI_RENVOI_MS = 60 * 1000;
export const ESSAIS_MAX = 5;
const DUREE_CACHE_RESEAUX_MS = 60 * 60 * 1000;

let cacheReseaux: { pays: string; reseaux: PayoutNetwork[]; expireLe: number } | null = null;

/** Réseaux Mobile Money du pays, gardés une heure : la liste change rarement. */
export const listerReseaux = async (): Promise<PayoutNetwork[]> => {
  const pays = PAYS();
  if (cacheReseaux && cacheReseaux.pays === pays && cacheReseaux.expireLe > Date.now()) return cacheReseaux.reseaux;
  const gateway = getPayoutGateway();
  if (!gateway.isConfigured()) throw new AppError("Le versement des loyers n'est pas encore disponible.", StatusCodes.SERVICE_UNAVAILABLE);
  const reseaux = await gateway.listNetworks(pays);
  cacheReseaux = { pays, reseaux, expireLe: Date.now() + DUREE_CACHE_RESEAUX_MS };
  return reseaux;
};

/**
 * Numéro national à partir d'une saisie libre. Sénégal : 9 chiffres commençant par 7,
 * avec ou sans indicatif 221. Ailleurs : 6 à 12 chiffres.
 */
export const normaliserNumero = (saisie: string, pays: string): string | null => {
  let chiffres = saisie.replace(/[\s.\-()]/g, "").replace(/^\+/, "").replace(/^00/, "");
  if (pays === "SN") {
    if (chiffres.length === 12 && chiffres.startsWith("221")) chiffres = chiffres.slice(3);
    return /^7\d{8}$/.test(chiffres) ? chiffres : null;
  }
  return /^\d{6,12}$/.test(chiffres) ? chiffres : null;
};

/** Numéro international pour l'envoi du SMS. */
const versInternational = (numero: string, pays: string) => (pays === "SN" ? `221${numero}` : numero);

const secret = () => process.env.ACCESS_TOKEN_SECRET ?? "seek-versement";

/** Empreinte liée au propriétaire : un code volé ne sert pas pour un autre compte. */
export const empreinteCode = (proprietaireId: string, code: string) =>
  createHmac("sha256", secret()).update(`${proprietaireId}:${code}`).digest("hex");

const codesEgaux = (a: string, b: string) => {
  const ba = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  return ba.length === bb.length && timingSafeEqual(ba, bb);
};

export const getMonCompteVersement = async (proprietaireId: string) => {
  const [compte, verification] = await Promise.all([
    prisma.compteVersement.findUnique({
      where: { proprietaireId },
      select: { reseau: true, reseauNom: true, pays: true, numero: true, verifieLe: true },
    }),
    prisma.verificationCompteVersement.findUnique({
      where: { proprietaireId },
      select: { reseauNom: true, numero: true, expireLe: true, envoyeLe: true },
    }),
  ]);
  return {
    compte,
    // Une vérification expirée n'est plus proposée : il faut redemander un code.
    verificationEnCours: verification && verification.expireLe > new Date() ? verification : null,
  };
};

/** Envoie un code au numéro choisi. Un nouveau code ne peut être demandé qu'une minute après le précédent. */
export const demanderCodeVerification = async (proprietaireId: string, saisie: { reseau: string; numero: string }) => {
  const pays = PAYS();
  const reseau = (await listerReseaux()).find((r) => r.code === saisie.reseau);
  if (!reseau) throw new AppError("Choisissez un réseau Mobile Money de la liste.", StatusCodes.BAD_REQUEST);
  const numero = normaliserNumero(saisie.numero, pays);
  if (!numero) {
    throw new AppError(pays === "SN" ? "Numéro invalide : 9 chiffres commençant par 7." : "Numéro invalide.", StatusCodes.BAD_REQUEST);
  }

  const precedente = await prisma.verificationCompteVersement.findUnique({ where: { proprietaireId }, select: { envoyeLe: true } });
  if (precedente && Date.now() - precedente.envoyeLe.getTime() < DELAI_RENVOI_MS) {
    throw new AppError("Un code vient d'être envoyé. Patientez une minute avant d'en demander un autre.", StatusCodes.TOO_MANY_REQUESTS);
  }

  const code = String(randomInt(100_000, 1_000_000));
  const donnees = {
    reseau: reseau.code,
    reseauNom: reseau.name,
    pays,
    numero,
    codeHash: empreinteCode(proprietaireId, code),
    expireLe: new Date(Date.now() + DUREE_CODE_MS),
    tentatives: 0,
    envoyeLe: new Date(),
  };
  await prisma.verificationCompteVersement.upsert({ where: { proprietaireId }, create: { proprietaireId, ...donnees }, update: donnees });

  const envoi = await sendSms(
    versInternational(numero, pays),
    `SEEK : votre code pour recevoir vos loyers sur ce numéro est ${code}. Valable 10 minutes. Ne le communiquez à personne.`
  );
  if (!envoi.success) {
    await prisma.verificationCompteVersement.delete({ where: { proprietaireId } }).catch(() => null);
    signalerErreur(new Error(envoi.messageRetour), "versement.sms_code_echec", { proprietaireId });
    throw new AppError("Le SMS n'a pas pu être envoyé. Vérifiez le numéro puis réessayez.", StatusCodes.BAD_GATEWAY);
  }
  return { numero, reseauNom: reseau.name, expireLe: donnees.expireLe };
};

/** Enregistre le numéro si le code est bon. Cinq essais au plus, puis il faut redemander un code. */
export const confirmerCodeVerification = async (proprietaireId: string, code: string) => {
  const verification = await prisma.verificationCompteVersement.findUnique({ where: { proprietaireId } });
  if (!verification || verification.expireLe < new Date()) {
    throw new AppError("Code expiré. Demandez un nouveau code.", StatusCodes.BAD_REQUEST);
  }
  if (verification.tentatives >= ESSAIS_MAX) {
    await prisma.verificationCompteVersement.delete({ where: { proprietaireId } }).catch(() => null);
    throw new AppError("Trop d'essais. Demandez un nouveau code.", StatusCodes.TOO_MANY_REQUESTS);
  }
  if (!/^\d{6}$/.test(code) || !codesEgaux(verification.codeHash, empreinteCode(proprietaireId, code))) {
    const { tentatives } = await prisma.verificationCompteVersement.update({
      where: { proprietaireId },
      data: { tentatives: { increment: 1 } },
      select: { tentatives: true },
    });
    const restants = ESSAIS_MAX - tentatives;
    throw new AppError(
      restants > 0 ? `Code incorrect. Encore ${restants} essai${restants > 1 ? "s" : ""}.` : "Code incorrect. Demandez un nouveau code.",
      StatusCodes.BAD_REQUEST
    );
  }

  const ancien = await prisma.compteVersement.findUnique({ where: { proprietaireId }, select: { numero: true } });
  const donnees = {
    reseau: verification.reseau,
    reseauNom: verification.reseauNom,
    pays: verification.pays,
    numero: verification.numero,
    verifieLe: new Date(),
  };
  const compte = await prisma.$transaction(async (tx) => {
    const enregistre = await tx.compteVersement.upsert({ where: { proprietaireId }, create: { proprietaireId, ...donnees }, update: donnees });
    await tx.verificationCompteVersement.delete({ where: { proprietaireId } });
    return enregistre;
  });

  // Un changement de numéro détourne potentiellement les loyers : le propriétaire est prévenu sur son téléphone de compte.
  if (ancien && ancien.numero !== compte.numero) {
    const proprietaire = await prisma.proprietaire.findUnique({ where: { id: proprietaireId }, select: { telephone: true } });
    if (proprietaire) {
      sendSms(
        proprietaire.telephone,
        `SEEK : le numéro de réception de vos loyers a été remplacé par ${compte.reseauNom} ${numeroMasque(compte.numero)}. Si ce n'est pas vous, contactez Seek immédiatement.`
      ).catch(() => null);
    }
  }

  relancerVersementsProprietaire(proprietaireId).catch((erreur: unknown) =>
    signalerErreur(erreur, "versement.relance_apres_numero", { proprietaireId })
  );
  return { reseau: compte.reseau, reseauNom: compte.reseauNom, pays: compte.pays, numero: compte.numero, verifieLe: compte.verifieLe };
};
