// Montant entier en toutes lettres, en français (orthographe traditionnelle : « quatre-vingts », « deux cents »,
// « vingt et un »), pour les quittances.

const UNITES = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize"];
const DIZAINES = ["", "dix", "vingt", "trente", "quarante", "cinquante", "soixante", "soixante", "quatre-vingt", "quatre-vingt"];

/** 0 à 99. */
const moinsDeCent = (n: number): string => {
  if (n <= 16) return UNITES[n]!;
  if (n < 20) return `dix-${UNITES[n - 10]}`;
  const dizaine = Math.floor(n / 10);
  let unite = n % 10;
  // 70-79 et 90-99 se construisent sur soixante-dix et quatre-vingt-dix.
  if (dizaine === 7 || dizaine === 9) unite += 10;
  const base = DIZAINES[dizaine]!;
  if (unite === 0) return dizaine === 8 ? "quatre-vingts" : base;
  if (unite === 1 && dizaine < 8) return `${base} et un`;
  if (unite === 11 && dizaine === 7) return `${base} et onze`;
  return `${base}-${moinsDeCent(unite)}`;
};

/** 0 à 999. finDeNombre : « cents » et « quatre-vingts » ne prennent le s qu'en fin de nombre. */
const moinsDeMille = (n: number, finDeNombre: boolean): string => {
  const centaines = Math.floor(n / 100);
  const reste = n % 100;
  let texte = "";
  if (centaines > 0) {
    texte = centaines === 1 ? "cent" : `${UNITES[centaines]} cent${reste === 0 && finDeNombre ? "s" : ""}`;
  }
  if (reste > 0) {
    let fin = moinsDeCent(reste);
    if (!finDeNombre && fin === "quatre-vingts") fin = "quatre-vingt";
    texte = texte ? `${texte} ${fin}` : fin;
  }
  return texte;
};

export const montantEnLettres = (montant: number): string => {
  const n = Math.round(Math.abs(montant));
  if (n === 0) return "zéro";
  const milliards = Math.floor(n / 1_000_000_000);
  const millions = Math.floor((n % 1_000_000_000) / 1_000_000);
  const milliers = Math.floor((n % 1_000_000) / 1000);
  const unites = n % 1000;
  const parties: string[] = [];
  if (milliards) parties.push(`${moinsDeMille(milliards, true)} milliard${milliards > 1 ? "s" : ""}`);
  if (millions) parties.push(`${moinsDeMille(millions, true)} million${millions > 1 ? "s" : ""}`);
  if (milliers) parties.push(milliers === 1 ? "mille" : `${moinsDeMille(milliers, false)} mille`);
  if (unites) parties.push(moinsDeMille(unites, true));
  return parties.join(" ");
};
