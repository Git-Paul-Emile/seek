import { StatusCodes } from "http-status-codes";
import { prisma } from "../config/database.js";
import { sendMail } from "../utils/mailer.js";
import { AppError } from "../utils/AppError.js";
import { envoyerNotification } from "./notification.service.js";

export interface DemandeContactAnnonce {
  nom: string;
  telephone: string;
  email?: string;
  message: string;
}

const escapeHtml = (value: string): string => value
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#39;");

export const envoyerDemandeContactAnnonce = async (bienId: string, demande: DemandeContactAnnonce) => {
  const bien = await prisma.bien.findFirst({
    where: { id: bienId, actif: true, statutAnnonce: "PUBLIE" },
    select: {
      id: true,
      titre: true,
      proprietaire: {
        select: { id: true, prenom: true, nom: true, telephone: true, email: true },
      },
    },
  });
  if (!bien) throw new AppError("Cette annonce n'est plus disponible.", StatusCodes.NOT_FOUND);

  const sujet = `Nouvelle demande via l'annonce ${bien.titre ?? "Seek"}`;
  const corps = [
    `Nom : ${demande.nom}`,
    `Téléphone : ${demande.telephone}`,
    `E-mail : ${demande.email || "Non renseigné"}`,
    "",
    demande.message,
  ].join("\n");

  await prisma.messageInterne.create({
    data: {
      proprietaireId: bien.proprietaire.id,
      bienId: bien.id,
      titre: sujet,
      corps,
      type: "DEMANDE_CONTACT",
    },
  });

  await envoyerNotification({
    type: "ALERTE",
    target: "owner",
    telephone: bien.proprietaire.telephone,
    email: bien.proprietaire.email,
    sujet,
    contenu: `Vous avez reçu une demande de ${demande.nom} pour « ${bien.titre ?? "votre annonce"} ». Consultez vos messages pour voir ses coordonnées.`,
    proprietaireId: bien.proprietaire.id,
    bienId: bien.id,
    noSmsEmail: true,
  }).catch(() => undefined);

  if (bien.proprietaire.email) {
    const messageHtml = escapeHtml(demande.message).replaceAll("\n", "<br>");
    await sendMail({
      to: bien.proprietaire.email,
      subject: sujet,
      html: `<p><strong>Nom :</strong> ${escapeHtml(demande.nom)}</p><p><strong>Téléphone :</strong> ${escapeHtml(demande.telephone)}</p><p><strong>E-mail :</strong> ${escapeHtml(demande.email || "Non renseigné")}</p><p>${messageHtml}</p>`,
      text: `${corps}\n\nAnnonce : ${bien.titre ?? bien.id}`,
    }).catch(() => undefined);
  }
};
