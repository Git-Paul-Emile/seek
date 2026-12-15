// Contrats de bail sur les modèles SVG de Seek (front/src/assets/modeles). Le serveur choisit le modèle
// selon le type de bail et fige, au moment de la génération, la valeur de chaque champ data-field.
// Le contenu enregistré est un JSON { format, modele, version, champs } que le front affiche et exporte en PDF.

export const VERSION_MODELES_CONTRAT = 1;

const MODELE_PAR_TYPE: Record<string, { modele: string; titre: string }> = {
  habitation: { modele: "contrat-habitation", titre: "Contrat de location (usage d'habitation)" },
  commercial: { modele: "contrat-commercial", titre: "Contrat de location (usage commercial)" },
  mixte: { modele: "contrat-mixte", titre: "Contrat de location (usage mixte)" },
};

/** Valeurs reprises des modèles de contrat précédents, à valider avant usage réel. */
const AVANCE_MOIS = 1;
const PREAVIS_PRENEUR_MOIS = 3;
const PREAVIS_BAILLEUR_MOIS = 6;

const LIBELLE_FREQUENCE: Record<string, string> = {
  journalier: "chaque jour",
  hebdomadaire: "chaque semaine",
  mensuel: "chaque mois",
  trimestriel: "chaque trimestre",
  semestriel: "chaque semestre",
  annuel: "chaque année",
};

export interface DonneesContrat {
  bail: {
    typeBail?: string | null;
    dateDebutBail: Date;
    dateFinBail?: Date | null;
    montantLoyer: number;
    montantCaution?: number | null;
    frequencePaiement?: string | null;
  };
  locataire: { nom: string; prenom: string; situationProfessionnelle?: string | null };
  proprietaire: { nom: string; prenom: string };
  bien: { adresse?: string | null; quartier?: string | null; ville?: string | null; region?: string | null };
  dateSignature: Date;
}

/** Type de bail inconnu ou absent : le modèle d'habitation, le plus courant. */
export const modeleContrat = (typeBail?: string | null) => MODELE_PAR_TYPE[(typeBail ?? "").trim().toLowerCase()] ?? MODELE_PAR_TYPE.habitation!;

const jourCourt = (date: Date) =>
  new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(date);

/** « 150 000 » : l'unité FCFA est écrite dans le modèle. */
const montant = (n: number) => Math.round(n).toLocaleString("fr-FR").replace(/\s/g, " ");

/** Durée en mois entiers : un bail du 1er janvier au 31 décembre dure un an (la date de fin est incluse). */
export const dureeBail = (debut: Date, fin?: Date | null): string => {
  if (!fin) return "durée indéterminée";
  const lendemain = new Date(fin.getTime() + 24 * 3600 * 1000);
  const mois =
    (lendemain.getUTCFullYear() - debut.getUTCFullYear()) * 12 +
    (lendemain.getUTCMonth() - debut.getUTCMonth()) -
    (lendemain.getUTCDate() < debut.getUTCDate() ? 1 : 0);
  if (mois <= 0) return "moins d'un mois";
  const ans = Math.floor(mois / 12);
  const reste = mois % 12;
  if (ans === 0) return `${mois} mois`;
  const texteAns = `${ans} an${ans > 1 ? "s" : ""}`;
  return reste === 0 ? texteAns : `${texteAns} et ${reste} mois`;
};

/** Champs data-field des modèles de contrat. Un champ sans valeur reste une ligne à compléter à la main. */
export const champsContrat = ({ bail, locataire, proprietaire, bien, dateSignature }: DonneesContrat): Record<string, string> => {
  const adresseBien = [bien.adresse, bien.quartier, bien.ville].filter(Boolean).join(", ");
  const ville = bien.ville || bien.region || "";
  return {
    "bailleur.nom": `${proprietaire.prenom} ${proprietaire.nom}`.trim(),
    // Comme les modèles précédents : le bailleur est domicilié à l'adresse du bien.
    "bailleur.adresse": adresseBien,
    "locataire.nom": `${locataire.prenom} ${locataire.nom}`.trim(),
    "locataire.profession": locataire.situationProfessionnelle ?? "",
    // Rue ou résidence seule : le quartier et la ville ont leurs propres champs dans les modèles.
    "bien.adresse": bien.adresse ?? "",
    "bien.quartier": bien.quartier ?? "",
    "bien.ville": ville,
    "bail.duree": dureeBail(bail.dateDebutBail, bail.dateFinBail),
    "bail.date_debut": jourCourt(bail.dateDebutBail),
    "bail.date_fin": bail.dateFinBail ? jourCourt(bail.dateFinBail) : "durée indéterminée",
    "bail.loyer_mensuel": montant(bail.montantLoyer),
    "bail.periodicite": LIBELLE_FREQUENCE[(bail.frequencePaiement ?? "mensuel").toLowerCase()] ?? "chaque mois",
    "bail.caution": montant(bail.montantCaution ?? 0),
    "bail.avance_mois": String(AVANCE_MOIS),
    "bail.preavis_preneur": String(PREAVIS_PRENEUR_MOIS),
    "bail.preavis_bailleur": String(PREAVIS_BAILLEUR_MOIS),
    "bail.ville_signature": ville,
    "bail.date_signature": jourCourt(dateSignature),
  };
};

/** Contenu à enregistrer dans Contrat.contenu, et son titre. */
export const genererContenuContrat = (donnees: DonneesContrat) => {
  const { modele, titre } = modeleContrat(donnees.bail.typeBail);
  const contenu = JSON.stringify({ format: "seek-svg", modele, version: VERSION_MODELES_CONTRAT, champs: champsContrat(donnees) });
  return { titre, contenu };
};
