import { prisma } from "../config/database.js";

const CONFIG_ID = "config";

export const getConfig = async () => {
  let config = await prisma.configMonetisation.findUnique({ where: { id: CONFIG_ID } });
  if (!config) {
    config = await prisma.configMonetisation.create({
      data: { id: CONFIG_ID },
    });
  }
  return config;
};

/** Interrupteur admin « Mises en avant payantes » : coupé, aucune nouvelle mise en avant ne peut être achetée. */
export const estMiseEnAvantActive = async (): Promise<boolean> => (await getConfig()).miseEnAvantActive;

/** Interrupteur admin « Versements automatiques » : coupé, aucun loyer n'est envoyé aux propriétaires. */
export const estVersementAutomatiqueActif = async (): Promise<boolean> => (await getConfig()).versementsAutomatiques;

export const updateConfig = async (data: {
  miseEnAvantActive: boolean;
  abonnementsActifs: boolean;
  quotaAnnoncesGratuites: number;
  versementsAutomatiques: boolean;
}) => {
  return prisma.configMonetisation.upsert({
    where: { id: CONFIG_ID },
    create: { id: CONFIG_ID, ...data },
    update: data,
  });
};
