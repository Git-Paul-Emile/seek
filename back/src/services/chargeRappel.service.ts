import { prisma } from "../config/database.js";
import { getFrontendBaseUrl } from "../config/external.js";
import { sendMail } from "../utils/mailer.js";
import { signalerErreur } from "../utils/monitoring.js";
import { ecartJours, jourLocal, jourVersDate } from "../utils/fuseauHoraire.js";
import { rattraperEcheance, type Periode } from "./calculCharges.js";

// Échéances des charges : une échéance passée avance d'elle-même à la suivante (aucun paiement n'est
// suivi), et les admins reçoivent un e-mail 7 jours avant, 3 jours avant et le jour même.
// Chaque rappel n'est envoyé qu'une fois (table ChargeRappel), même si la tâche tourne plusieurs fois par jour.

export const DELAIS_RAPPEL_JOURS = [7, 3, 0] as const;

const LIBELLE_PERIODICITE: Record<Periode, string> = { JOUR: "par jour", SEMAINE: "par semaine", MOIS: "par mois", ANNEE: "par an" };

const echapper = (texte: string) =>
  texte.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");

const formatMontant = (montant: number) => `${montant.toLocaleString("fr-FR")} FCFA`;

const jourLisible = (jour: string) =>
  new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(jourVersDate(jour));

const jourDe = (date: Date) => date.toISOString().slice(0, 10);

/** Charges récurrentes encore comptées : ni suspendues, ni arrivées à leur date de fin. */
const chargesSuivies = (aujourdhui: string) =>
  prisma.charge.findMany({
    where: {
      periodicite: { not: "PONCTUELLE" },
      statut: { not: "SUSPENDU" },
      prochaineEcheance: { not: null },
      OR: [{ dateFin: null }, { dateFin: { gt: jourVersDate(aujourdhui) } }],
    },
    select: { id: true, nom: true, fournisseur: true, montant: true, periodicite: true, prochaineEcheance: true, dateFin: true },
  });

/** Avance chaque échéance passée à la première échéance égale ou postérieure à aujourd'hui. */
export const avancerEcheancesPassees = async (aujourdhui = jourLocal()) => {
  let avancees = 0;
  for (const charge of await chargesSuivies(aujourdhui)) {
    const actuelle = jourDe(charge.prochaineEcheance!);
    if (actuelle >= aujourdhui) continue;
    const suivante = rattraperEcheance(actuelle, charge.periodicite as Periode, aujourdhui);
    await prisma.charge.update({ where: { id: charge.id }, data: { prochaineEcheance: jourVersDate(suivante) } });
    avancees += 1;
  }
  return avancees;
};

const contenuRappel = (
  charge: { nom: string; fournisseur: string; montant: number; periodicite: string },
  echeance: string,
  joursAvant: number
) => {
  const quand = joursAvant === 0 ? "aujourd'hui" : `dans ${joursAvant} jours, le ${jourLisible(echeance)}`;
  const montant = `${formatMontant(charge.montant)} ${LIBELLE_PERIODICITE[charge.periodicite as Periode] ?? ""}`.trim();
  const lien = `${getFrontendBaseUrl()}/admin/charges`;
  return {
    subject: `Seek : « ${charge.nom} » se renouvelle ${joursAvant === 0 ? "aujourd'hui" : `dans ${joursAvant} jours`}`,
    text: `${charge.nom} (${charge.fournisseur}) se renouvelle ${quand}. Montant : ${montant}.\nGérer les charges : ${lien}`,
    html:
      `<p>La charge <strong>${echapper(charge.nom)}</strong> (${echapper(charge.fournisseur)}) se renouvelle ${quand}.</p>` +
      `<p>Montant : <strong>${echapper(montant)}</strong></p>` +
      `<p><a href="${echapper(lien)}">Gérer les charges dans l'administration</a></p>`,
  };
};

/** Le rappel est réservé avant l'envoi : deux passages simultanés ne peuvent pas l'envoyer deux fois. */
const reserverRappel = async (chargeId: string, echeance: string, joursAvant: number) => {
  try {
    const rappel = await prisma.chargeRappel.create({ data: { chargeId, echeance: jourVersDate(echeance), joursAvant } });
    return rappel.id;
  } catch (erreur) {
    if ((erreur as { code?: string }).code === "P2002") return null; // déjà envoyé
    throw erreur;
  }
};

/**
 * Envoie les rappels du jour. Si aucun admin n'a pu être prévenu, la réservation est libérée et
 * le rappel sera retenté au passage suivant ; un échec partiel est seulement signalé.
 */
export const envoyerRappelsEcheances = async (aujourdhui = jourLocal()) => {
  const admins = await prisma.admin.findMany({ select: { email: true } });
  if (admins.length === 0) return 0;

  let envoyes = 0;
  for (const charge of await chargesSuivies(aujourdhui)) {
    const echeance = jourDe(charge.prochaineEcheance!);
    const joursAvant = ecartJours(aujourdhui, echeance);
    if (!(DELAIS_RAPPEL_JOURS as readonly number[]).includes(joursAvant)) continue;
    // Une charge résiliée avant son échéance ne se renouvellera pas.
    if (charge.dateFin && jourDe(charge.dateFin) <= echeance) continue;

    const rappelId = await reserverRappel(charge.id, echeance, joursAvant);
    if (!rappelId) continue;
    const contenu = contenuRappel(charge, echeance, joursAvant);
    const resultats = await Promise.allSettled(admins.map(({ email }) => sendMail({ to: email, ...contenu })));
    const echecs = resultats.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    for (const echec of echecs) signalerErreur(echec.reason, "charge.rappel", { chargeId: charge.id, echeance, joursAvant });
    if (echecs.length === resultats.length) {
      await prisma.chargeRappel.delete({ where: { id: rappelId } }).catch(() => null);
    } else {
      envoyes += 1;
    }
  }
  return envoyes;
};

/** Tâche planifiée : avancer les échéances passées, puis envoyer les rappels du jour. */
export const traiterEcheancesCharges = async () => {
  const aujourdhui = jourLocal();
  const avancees = await avancerEcheancesPassees(aujourdhui);
  const rappels = await envoyerRappelsEcheances(aujourdhui);
  return { avancees, rappels };
};
