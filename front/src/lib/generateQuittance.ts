import JSZip from "jszip";
import modeleQuittance from "@/assets/modeles/quittance.svg?raw";
import { formatMontant } from "@/lib/fcfa";
import { montantEnLettres } from "@/lib/montantEnLettres";
import { remplirModele, svgVersPdf } from "@/lib/modeleSvg";

// Quittance de loyer sur le modèle SVG de Seek (docs/models/SEEK_modele_quittance.svg) :
// talon détachable et quittance du propriétaire, au format compact 297 × 133,25 mm.

// ─── Types ────────────────────────────────────────────────────────────────────

export interface QuittanceData {
  numero: string;
  /** Date d'émission, déjà mise en forme (« 15/12/2026 »). */
  dateGeneration: string;
  dateEcheance: string;
  datePaiement: string;
  modePaiement?: string;
  reference?: string;
  note?: string;
  montantLoyer: number;
  statut: string;
  /** Fréquence du bail (mensuel par défaut) : elle fixe la fin de la période couverte. */
  frequence?: string | null;
  bienTitre?: string;
  bienAdresse?: string;
  bienVille?: string;
  bienPays?: string;
  proprietaireNom: string;
  proprietaireTelephone?: string;
  locataireNom: string;
  locataireTelephone?: string;
}

const PAGE = { largeurMm: 297, hauteurMm: 133.25 };
const MOIS_PAR_FREQUENCE: Record<string, number> = { mensuel: 1, trimestriel: 3, semestriel: 6, annuel: 12 };
const JOURS_PAR_FREQUENCE: Record<string, number> = { journalier: 1, hebdomadaire: 7 };

const jourCourt = (date: Date) => date.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
const moisAnnee = (date: Date) => date.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });

/** Période couverte par une échéance : de sa date à la veille de l'échéance suivante. */
export const periodeQuittance = (dateEcheance: string, frequence?: string | null) => {
  const debut = new Date(dateEcheance);
  const cle = (frequence ?? "mensuel").toLowerCase();
  const fin = new Date(debut);
  if (JOURS_PAR_FREQUENCE[cle]) {
    fin.setDate(fin.getDate() + JOURS_PAR_FREQUENCE[cle] - 1);
  } else {
    fin.setMonth(fin.getMonth() + (MOIS_PAR_FREQUENCE[cle] ?? 1));
    fin.setDate(fin.getDate() - 1);
  }
  const libelle = moisAnnee(debut) === moisAnnee(fin) ? moisAnnee(debut) : `${moisAnnee(debut)} à ${moisAnnee(fin)}`;
  return { debut: jourCourt(debut), fin: jourCourt(fin), libelle };
};

/** Valeurs des champs data-field du modèle de quittance. */
export const champsQuittance = (data: QuittanceData): Record<string, string> => {
  const periode = periodeQuittance(data.dateEcheance, data.frequence);
  const adresse = [data.bienAdresse, data.bienVille].filter(Boolean).join(", ") || data.bienTitre || "";
  return {
    "quittance.numero": data.numero,
    "quittance.date_emission": data.dateGeneration,
    "bailleur.nom": data.proprietaireNom,
    "locataire.nom": data.locataireNom,
    "bien.adresse": adresse,
    "quittance.total_chiffres": formatMontant(data.montantLoyer),
    "quittance.total_lettres": montantEnLettres(data.montantLoyer),
    "quittance.periode_debut": periode.debut,
    "quittance.periode_fin": periode.fin,
    "quittance.periode_libelle": periode.libelle,
    "paiement.date": jourCourt(new Date(data.datePaiement)),
    "bailleur.ville_signature": data.bienVille ?? "",
  };
};

const construirePdf = (data: QuittanceData) => svgVersPdf(remplirModele(modeleQuittance, champsQuittance(data)), PAGE);

const nomFichier = (data: QuittanceData) => {
  const mois = new Date(data.dateEcheance).toLocaleDateString("fr-FR", { month: "2-digit", year: "numeric" }).replace("/", "-");
  return `quittance-${mois}-${data.numero}.pdf`;
};

export async function generateQuittancePDF(data: QuittanceData): Promise<void> {
  const pdf = await construirePdf(data);
  pdf.save(nomFichier(data));
}

/** PDF de la quittance en Blob, sans téléchargement. */
export async function generateQuittancePDFBlob(data: QuittanceData): Promise<Blob> {
  return (await construirePdf(data)).output("blob");
}

/**
 * Ouvre la quittance dans un nouvel onglet. L'onglet est ouvert tout de suite, pendant le clic :
 * ouvert après la génération, il serait bloqué par le navigateur.
 */
export async function openQuittancePDF(data: QuittanceData): Promise<void> {
  const onglet = window.open("", "_blank");
  try {
    const url = (await construirePdf(data)).output("bloburl") as unknown as string;
    if (onglet) onglet.location.href = url;
    else window.location.assign(url);
  } catch (erreur) {
    onglet?.close();
    throw erreur;
  }
}

/** Télécharge toutes les quittances fournies dans un fichier ZIP. */
export async function downloadAllQuittancesZip(quittances: QuittanceData[], zipName = "quittances.zip"): Promise<void> {
  const zip = new JSZip();
  for (const data of quittances) {
    zip.file(nomFichier(data), await generateQuittancePDFBlob(data));
  }
  const content = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(content);
  const a = document.createElement("a");
  a.href = url;
  a.download = zipName;
  a.click();
  URL.revokeObjectURL(url);
}
