import { useEffect, useMemo, useRef, useState } from "react";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import { lireContratSvg, modeleDuContrat, PAGE_CONTRAT } from "@/lib/contratSvg";
import { remplirModele, svgVersPdf } from "@/lib/modeleSvg";
import { STYLES_TEXTE_RICHE } from "@/lib/stylesTexteRiche";

// Aperçu et PDF d'un contrat de bail. Format actuel : modèle SVG de Seek rempli avec les valeurs figées.
// Les contrats générés avant ce format (HTML) restent affichés et exportés comme avant.

const nomFichier = (titre: string) => `${titre.replace(/\s+/g, "_")}.pdf`;

export function useDocumentContrat(contenu: string | null | undefined, titre: string) {
  const contratSvg = useMemo(() => lireContratSvg(contenu), [contenu]);
  const svgRempli = useMemo(() => {
    if (!contratSvg) return null;
    const modele = modeleDuContrat(contratSvg);
    return modele ? remplirModele(modele, contratSvg.champs) : null;
  }, [contratSvg]);
  const [url, setUrl] = useState<string | null>(null);
  const refHtml = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!svgRempli) {
      setUrl(null);
      return;
    }
    const objet = URL.createObjectURL(new Blob([svgRempli], { type: "image/svg+xml" }));
    setUrl(objet);
    return () => URL.revokeObjectURL(objet);
  }, [svgRempli]);

  const telechargerPdf = async () => {
    if (svgRempli) {
      (await svgVersPdf(svgRempli, PAGE_CONTRAT)).save(nomFichier(titre));
      return;
    }
    const element = refHtml.current;
    if (!element) throw new Error("Contrat non affiché");
    const canvas = await html2canvas(element, { scale: 2, useCORS: true });
    const pdf = new jsPDF("p", "mm", "a4");
    const largeurPage = pdf.internal.pageSize.getWidth();
    const hauteurPage = pdf.internal.pageSize.getHeight();
    const hauteurImage = (canvas.height * largeurPage) / canvas.width;
    const image = canvas.toDataURL("image/png");
    for (let y = 0; y < hauteurImage; y += hauteurPage) {
      if (y > 0) pdf.addPage();
      pdf.addImage(image, "PNG", 0, -y, largeurPage, hauteurImage);
    }
    pdf.save(nomFichier(titre));
  };

  const apercu = contratSvg ? (
    url ? (
      <img src={url} alt={titre} className="mx-auto w-full max-w-[794px] rounded-control border border-filet bg-white" />
    ) : (
      <div className="mx-auto aspect-[210/297] w-full max-w-[794px] animate-pulse rounded-control bg-surface" aria-label="Préparation du contrat" />
    )
  ) : contenu ? (
    // Ancien format : rendu figé à 700 px de large, c'est cette zone que le PDF capture.
    <div className="overflow-x-auto pb-2">
      <div ref={refHtml} className="w-full min-w-[700px] rounded-control border border-filet bg-white p-8">
        <div className={`break-words ${STYLES_TEXTE_RICHE}`} dangerouslySetInnerHTML={{ __html: contenu }} />
      </div>
    </div>
  ) : null;

  return { apercu, telechargerPdf };
}
