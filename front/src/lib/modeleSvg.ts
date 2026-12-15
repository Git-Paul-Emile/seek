import jsPDF from "jspdf";

// Modèles SVG de Seek (contrats, quittances) : chaque zone de donnée est un élément portant data-field.
// Le texte y est inséré par textContent (jamais interprété comme du balisage), puis un texte trop long
// pour sa place est réduit, mesuré par le navigateur lui-même.

/** Taille minimale d'un texte réduit, en part de sa taille d'origine : au-delà, il deviendrait illisible. */
const REDUCTION_MAX = 0.6;
const MARGE_DROITE = 40;

const nombre = (element: Element, attribut: string) => Number(element.getAttribute(attribut));

/** Ligne de saisie (soulignement) placée sous un champ : elle borne la largeur disponible. */
const soulignement = (texte: SVGTextElement, lignes: SVGLineElement[]): SVGLineElement | null => {
  const x = nombre(texte, "x");
  const y = nombre(texte, "y");
  return (
    lignes.find((l) => {
      const y1 = nombre(l, "y1");
      return y1 > y && y1 - y <= 20 && nombre(l, "x1") <= x + 4 && nombre(l, "x2") > x;
    }) ?? null
  );
};

/** Largeur disponible pour un texte : jusqu'à son soulignement, ou jusqu'à la marge droite de la page. */
const largeurDisponible = (texte: SVGTextElement, lignes: SVGLineElement[], largeurPage: number): number => {
  const ligne = soulignement(texte, lignes);
  const x = nombre(texte, "x");
  if (ligne) return nombre(ligne, "x2") - x - 4;
  // Texte centré (nom sous une signature) : il dispose de la largeur de son cadre.
  if (texte.getAttribute("text-anchor") === "middle") return 300;
  return largeurPage - x - MARGE_DROITE;
};

/**
 * Ligne de suite : une ligne de saisie vide juste sous celle du champ, prévue par le modèle pour
 * continuer un texte long (adresse du talon de quittance, par exemple).
 */
const ligneDeSuite = (ligne: SVGLineElement, lignes: SVGLineElement[], textes: SVGTextElement[]): SVGLineElement | null => {
  const y = nombre(ligne, "y1");
  return (
    lignes.find((l) => {
      const y1 = nombre(l, "y1");
      if (y1 <= y + 20 || y1 > y + 70 || nombre(l, "x1") > nombre(ligne, "x1") || nombre(l, "x2") < nombre(ligne, "x2") - 10) return false;
      // Vide : aucun texte n'est posé sur cette ligne.
      return !textes.some((t) => nombre(t, "y") < y1 && y1 - nombre(t, "y") <= 20 && nombre(t, "x") < nombre(l, "x2") && nombre(t, "x") >= nombre(l, "x1") - 4);
    }) ?? null
  );
};

/** Réduit la taille d'un texte qui déborde, sans descendre sous REDUCTION_MAX. Vrai si le texte tient. */
const reduire = (texte: SVGTextElement, disponible: number, tailleOrigine: number): boolean => {
  const longueur = texte.getComputedTextLength();
  if (!(longueur > disponible) || disponible <= 0) return true;
  const taille = Math.max(tailleOrigine * REDUCTION_MAX, (tailleOrigine * disponible) / longueur);
  texte.setAttribute("font-size", taille.toFixed(2));
  return texte.getComputedTextLength() <= disponible + 0.5;
};

/** Dernier recours : coupe le texte et termine par « … » pour qu'il ne sorte jamais de sa zone. */
const tronquer = (texte: SVGTextElement, disponible: number) => {
  const zone = texte.querySelector("tspan") ?? texte;
  const complet = zone.textContent ?? "";
  let fin = complet.length;
  while (fin > 1 && texte.getComputedTextLength() > disponible) {
    fin -= 1;
    zone.textContent = `${complet.slice(0, fin).trimEnd()}…`;
  }
};

/** Coupe le texte au dernier mot qui tient dans la largeur ; renvoie la suite. */
const couperAuMot = (texte: SVGTextElement, disponible: number): string => {
  const zone = texte.querySelector("tspan") ?? texte;
  const mots = (zone.textContent ?? "").split(" ");
  let n = mots.length;
  while (n > 1) {
    zone.textContent = mots.slice(0, n).join(" ");
    if (texte.getComputedTextLength() <= disponible) break;
    n -= 1;
  }
  zone.textContent = mots.slice(0, n).join(" ");
  return mots.slice(n).join(" ");
};

/** Remplit les champs et ajuste les textes qui débordent. Le SVG est mesuré hors écran, dans la page. */
export const remplirModele = (modele: string, champs: Record<string, string>): string => {
  const doc = new DOMParser().parseFromString(modele, "image/svg+xml");
  for (const noeud of Array.from(doc.querySelectorAll("[data-field]"))) {
    const cle = noeud.getAttribute("data-field") ?? "";
    noeud.textContent = champs[cle]?.trim() || " ";
  }

  const racine = doc.documentElement;
  const largeurPage = Number(racine.getAttribute("viewBox")?.split(/\s+/)[2] ?? 794);
  const conteneur = document.createElement("div");
  conteneur.setAttribute("aria-hidden", "true");
  conteneur.style.cssText = "position:absolute;left:-10000px;top:0;width:0;height:0;overflow:hidden;visibility:hidden";
  const svg = document.importNode(racine, true) as unknown as SVGSVGElement;
  conteneur.appendChild(svg);
  document.body.appendChild(conteneur);
  try {
    const lignes = Array.from(svg.querySelectorAll<SVGLineElement>("line.line"));
    const tousTextes = Array.from(svg.querySelectorAll<SVGTextElement>("text"));
    const textes = tousTextes.filter((t) => t.querySelector("[data-field]"));
    for (const texte of textes) {
      const taille = Number(texte.getAttribute("font-size") ?? 14);
      const disponible = largeurDisponible(texte, lignes, largeurPage);
      if (reduire(texte, disponible, taille)) continue;

      // Trop long même réduit : on continue sur la ligne de saisie suivante si le modèle en prévoit une.
      const ligne = soulignement(texte, lignes);
      const suite = ligne ? ligneDeSuite(ligne, lignes, tousTextes) : null;
      if (ligne && suite) {
        texte.setAttribute("font-size", String(taille));
        const reste = couperAuMot(texte, disponible);
        reduire(texte, disponible, taille);
        const texteSuite = texte.cloneNode(true) as SVGTextElement;
        texteSuite.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
        texteSuite.querySelectorAll("[data-field]").forEach((n) => n.removeAttribute("data-field"));
        (texteSuite.querySelector("tspan") ?? texteSuite).textContent = reste;
        texteSuite.setAttribute("font-size", String(taille));
        texteSuite.setAttribute("x", String(nombre(suite, "x1") + 4));
        texteSuite.setAttribute("y", String(nombre(suite, "y1") - (nombre(ligne, "y1") - nombre(texte, "y"))));
        texte.after(texteSuite);
        tousTextes.push(texteSuite);
        const disponibleSuite = nombre(suite, "x2") - nombre(suite, "x1") - 8;
        if (!reduire(texteSuite, disponibleSuite, taille)) tronquer(texteSuite, disponibleSuite);
        continue;
      }
      tronquer(texte, disponible);
    }
    return new XMLSerializer().serializeToString(svg);
  } finally {
    conteneur.remove();
  }
};

/** Dessine un SVG sur un canvas, à la largeur voulue en pixels. */
const svgVersCanvas = (svgTexte: string, largeurPx: number): Promise<HTMLCanvasElement> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svgTexte], { type: "image/svg+xml" }));
    const image = new Image();
    image.onload = () => {
      try {
        const echelle = largeurPx / image.naturalWidth;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.naturalWidth * echelle);
        canvas.height = Math.round(image.naturalHeight * echelle);
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas indisponible");
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas);
      } catch (erreur) {
        reject(erreur);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Le modèle n'a pas pu être dessiné."));
    };
    image.src = url;
  });

/**
 * PDF d'une page aux dimensions du modèle (en mm). Rendu à environ 300 dpi pour une impression nette.
 */
export const svgVersPdf = async (svgTexte: string, page: { largeurMm: number; hauteurMm: number }): Promise<jsPDF> => {
  const largeurPx = Math.round((page.largeurMm / 25.4) * 300);
  const canvas = await svgVersCanvas(svgTexte, largeurPx);
  const pdf = new jsPDF({
    orientation: page.largeurMm > page.hauteurMm ? "landscape" : "portrait",
    unit: "mm",
    format: [page.largeurMm, page.hauteurMm],
  });
  pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, page.largeurMm, page.hauteurMm);
  return pdf;
};

