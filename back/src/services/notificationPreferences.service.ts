import { prisma } from "../config/database.js";
import { AppError } from "../utils/AppError.js";
import { StatusCodes } from "http-status-codes";
import {
  CANAUX_DISPONIBLES,
  CANAL_PAR_DEFAUT,
  estCanalValide,
  type CanalNotification,
} from "../types/notificationChannels.types.js";

const getConfiguredChannels = (): CanalNotification[] =>
  CANAUX_DISPONIBLES.filter((canal) => {
    if (canal === "SMS") return Boolean(process.env.SENDTEXT_API_KEY && process.env.SENDTEXT_API_SECRET);
    if (canal === "EMAIL") return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
    return Boolean(process.env.WHATSAPP_API_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
  });

export const getCanauxProprietaire = async (proprietaireId: string) => {
  const proprietaire = await prisma.proprietaire.findUnique({
    where: { id: proprietaireId },
    select: { canauxNotification: true },
  });

  if (!proprietaire) {
    throw new AppError("Compte introuvable", StatusCodes.NOT_FOUND);
  }

  const canauxDisponibles = getConfiguredChannels();
  const canalParDefaut = canauxDisponibles.includes(CANAL_PAR_DEFAUT)
    ? CANAL_PAR_DEFAUT
    : canauxDisponibles[0] ?? CANAL_PAR_DEFAUT;
  const canauxEnregistres = proprietaire.canauxNotification as CanalNotification[];
  const canauxActifs = canauxEnregistres.filter((canal) => canauxDisponibles.includes(canal));
  const canaux =
    canauxActifs.length === 1 ? canauxActifs : [canalParDefaut];

  return {
    canaux,
    canauxDisponibles,
    canauxMultiplesDisponibles: false,
  };
};

export const updateCanauxProprietaire = async (
  proprietaireId: string,
  canaux: string[]
) => {
  const proprietaire = await prisma.proprietaire.findUnique({
    where: { id: proprietaireId },
    select: { email: true },
  });

  if (!proprietaire) {
    throw new AppError("Compte introuvable", StatusCodes.NOT_FOUND);
  }

  if (!Array.isArray(canaux) || canaux.length === 0) {
    throw new AppError("Sélectionnez au moins un canal de notification", StatusCodes.BAD_REQUEST);
  }

  const canauxUniques = Array.from(new Set(canaux));
  const canauxInvalides = canauxUniques.filter((canal) => !estCanalValide(canal));
  if (canauxInvalides.length > 0) {
    throw new AppError(
      `Canal(aux) invalide(s) : ${canauxInvalides.join(", ")}`,
      StatusCodes.BAD_REQUEST
    );
  }

  const canauxValides = canauxUniques as CanalNotification[];
  const canauxDisponibles = getConfiguredChannels();
  const canauxNonConfigures = canauxValides.filter((canal) => !canauxDisponibles.includes(canal));
  if (canauxNonConfigures.length > 0) {
    throw new AppError(
      `Canal non configuré sur SEEK : ${canauxNonConfigures.join(", ")}`,
      StatusCodes.SERVICE_UNAVAILABLE
    );
  }

  if (canauxValides.includes("EMAIL") && !proprietaire.email) {
    throw new AppError(
      "Ajoutez un e-mail à votre profil avant d'activer le canal e-mail.",
      StatusCodes.BAD_REQUEST
    );
  }

  if (canauxValides.length > 1) {
    throw new AppError(
      "Les notifications sur plusieurs canaux ne sont pas encore disponibles. Aucun paiement n'a été enregistré.",
      StatusCodes.SERVICE_UNAVAILABLE
    );
  }

  const updated = await prisma.proprietaire.update({
    where: { id: proprietaireId },
    data: {
      canauxNotification: canauxValides,
      canauxNotificationPayes: false,
    },
    select: { canauxNotification: true },
  });

  return {
    canaux: updated.canauxNotification,
  };
};
