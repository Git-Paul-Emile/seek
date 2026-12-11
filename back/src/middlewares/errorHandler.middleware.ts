import type { NextFunction, Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import { AppError } from "../utils/AppError.js";

/** Message renvoyé pour toute erreur imprévue : le détail reste dans les logs et dans Sentry. */
export const MESSAGE_ERREUR_INTERNE = "Une erreur interne est survenue. Réessayez dans quelques instants.";

const estErreurPrisma = (err: Error): err is Error & { code: string } =>
  "code" in err && typeof err.code === "string" && /^P\d{4}$/.test(err.code);

/**
 * Dernier middleware de la chaîne : traduit une erreur en réponse HTTP.
 * Ne renvoie jamais au client de message ORM, de nom de champ ou de table, ni de pile d'appels.
 */
export const gestionnaireErreurs = (err: Error, _req: Request, res: Response, _next: NextFunction): void => {
  // Les AppError portent un message écrit pour l'utilisateur : il peut être renvoyé tel quel.
  if (err instanceof AppError) {
    if (err.statusCode >= StatusCodes.INTERNAL_SERVER_ERROR) console.error(err);
    res.status(err.statusCode).json({ message: err.message });
    return;
  }

  console.error(err);
  if (estErreurPrisma(err) && err.code === "P2002") {
    res.status(StatusCodes.CONFLICT).json({ message: "Cette valeur est déjà utilisée." });
    return;
  }
  if (estErreurPrisma(err) && err.code === "P2025") {
    res.status(StatusCodes.NOT_FOUND).json({ message: "Ressource non trouvée" });
    return;
  }
  res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({ message: MESSAGE_ERREUR_INTERNE });
};
