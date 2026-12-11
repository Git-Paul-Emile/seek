import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { AppError } from "../utils/AppError.js";
import { gestionnaireErreurs, MESSAGE_ERREUR_INTERNE } from "./errorHandler.middleware.js";

const appQuiLeve = (erreur: Error) => {
  const app = express();
  app.get("/", () => {
    throw erreur;
  });
  app.use(gestionnaireErreurs);
  return app;
};

const erreurPrisma = (code: string, message: string) => Object.assign(new Error(message), { code, meta: { target: ["email"] } });

describe("gestionnaire d'erreurs global", () => {
  it("renvoie le message d'une erreur métier avec son code HTTP", async () => {
    const reponse = await request(appQuiLeve(new AppError("Annonce introuvable", 404))).get("/");
    expect(reponse.status).toBe(404);
    expect(reponse.body).toEqual({ message: "Annonce introuvable" });
  });

  it("masque le message d'une erreur imprévue", async () => {
    const reponse = await request(appQuiLeve(new Error("connect ECONNREFUSED 10.0.0.5:5432"))).get("/");
    expect(reponse.status).toBe(500);
    expect(reponse.body).toEqual({ message: MESSAGE_ERREUR_INTERNE });
  });

  it("ne révèle pas le champ en conflit d'une contrainte d'unicité", async () => {
    const reponse = await request(appQuiLeve(erreurPrisma("P2002", "Unique constraint failed on the fields: (`email`)"))).get("/");
    expect(reponse.status).toBe(409);
    expect(JSON.stringify(reponse.body)).not.toContain("email");
  });

  it("masque toute autre erreur de base de données", async () => {
    const reponse = await request(appQuiLeve(erreurPrisma("P2003", "Foreign key constraint failed on Transaction_bienId_fkey"))).get("/");
    expect(reponse.status).toBe(500);
    expect(reponse.body).toEqual({ message: MESSAGE_ERREUR_INTERNE });
  });
});
