import habitation from "@/assets/modeles/contrat-habitation.svg?raw";
import commercial from "@/assets/modeles/contrat-commercial.svg?raw";
import mixte from "@/assets/modeles/contrat-mixte.svg?raw";

// Contrats sur les modèles SVG de Seek. Le serveur fige, à la génération du contrat, le modèle utilisé,
// sa version et la valeur de chaque champ : le document reste identique même si le bail change ensuite.
// Un modèle modifié doit recevoir une nouvelle version (nouveau fichier) pour ne pas changer les anciens contrats.

export const MODELES_CONTRAT = {
  "contrat-habitation": { 1: habitation },
  "contrat-commercial": { 1: commercial },
  "contrat-mixte": { 1: mixte },
} as const satisfies Record<string, Record<number, string>>;

export type ModeleContrat = keyof typeof MODELES_CONTRAT;

export interface ContratSvg {
  format: "seek-svg";
  modele: ModeleContrat;
  version: number;
  champs: Record<string, string>;
}

/** Contrat au format SVG, ou null pour un ancien contrat enregistré en HTML. */
export const lireContratSvg = (contenu: string | null | undefined): ContratSvg | null => {
  if (!contenu || !contenu.trimStart().startsWith("{")) return null;
  try {
    const valeur = JSON.parse(contenu) as Partial<ContratSvg>;
    if (valeur.format !== "seek-svg" || !valeur.modele || !(valeur.modele in MODELES_CONTRAT) || typeof valeur.champs !== "object") return null;
    return valeur as ContratSvg;
  } catch {
    return null;
  }
};

/** Texte SVG du modèle et de la version figés dans le contrat. */
export const modeleDuContrat = (contrat: ContratSvg): string | null =>
  (MODELES_CONTRAT[contrat.modele] as Record<number, string>)[contrat.version] ?? null;

export const PAGE_CONTRAT = { largeurMm: 210, hauteurMm: 297 };
