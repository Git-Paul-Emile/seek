import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { format } from "date-fns";
import { fetchTraitementMedias, type Bien, type SaveDraftPayload, type TraitementMedias } from "@/api/bien";
import { messageErreurApi } from "@/lib/erreurApi";
import type { UsageBien } from "@/lib/usage";
import type { TypeLogement } from "@/api/typeLogement";
import type { StatutBien } from "@/api/statutBien";
import { fetchQuartierProche, fetchVilles, type Pays, type Region, type Ville, type Quartier } from "@/api/geo";
import { isAxiosError } from "axios";
import { fetchChampsForTypeLogement } from "@/api/typeLogementChamp";
import { fetchEquipementsForTypeLogement } from "@/api/typeLogementEquipement";
import { fetchMeublesForTypeLogement } from "@/api/typeLogementMeuble";
import { useTypeLogements } from "@/hooks/useTypeLogements";
import { useStatutsBien } from "@/hooks/useStatutsBien";
import { useBienById, useBrouillonBien, useCreateBien, useEnregistrerBrouillon } from "@/hooks/useBien";
import { useBailActif } from "@/hooks/useBail";
import { usePays, useRegions, useVillesByRegion, useQuartiers } from "@/hooks/useGeo";
import { useChampsForTypeLogement } from "@/hooks/useTypeLogementChamp";
import { validateDynamicValues } from "@/components/form/validateDynamicValues";
import { DESCRIPTION_MAX, DESCRIPTION_MIN, ETAPES, ETAPES_VALIDEES, FREQUENCES, PHOTOS_MIN, type EtapeId } from "./etapes";

// État, validation, brouillon automatique et envoi du formulaire d'annonce.
// La logique métier est celle de l'ancien formulaire à onglets, réorganisée en 8 étapes.

/** Progression affichée pendant l'envoi d'une annonce avec de nouveaux médias. */
export interface ProgressionEnvoi {
  /** « envoi » : fichiers en route vers le serveur ; ensuite, traitement en arrière-plan. */
  phase: "envoi" | "photos" | "video" | "soumission";
  pourcent: number;
  libelle: string;
  nouvelleTentative: boolean;
}

const INTERVALLE_SUIVI_MS = 1500;
const DUREE_MAX_SUIVI_MS = 15 * 60 * 1000;

/** Le traitement en arrière-plan a échoué définitivement : message destiné au propriétaire. */
class EchecTraitementMedias extends Error {}

const libelleTraitement = (traitement: TraitementMedias): string => {
  if (traitement.etat === "en_attente" && !traitement.progression) return "Fichiers reçus, traitement sur le point de démarrer";
  switch (traitement.progression?.etape) {
    case "video":
      return "Envoi de la vidéo";
    case "soumission":
      return "Envoi à la modération";
    default:
      return "Traitement des photos (compression et filigrane)";
  }
};

const attendre = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface PhotoLocale {
  file: File;
  preview: string;
}

export interface AnnonceValeurs {
  typeLogement: TypeLogement | null;
  /** Ce que le propriétaire fait du bien : le reste du formulaire en dépend. */
  usage: UsageBien | null;
  /** Espace événementiel : nombre maximal de personnes. */
  capaciteAccueil: string;
  statutBien: StatutBien | null;
  titre: string;
  description: string;
  pays: Pays | null;
  region: Region | null;
  ville: Ville | null;
  quartier: Quartier | null;
  latitude: number | null;
  longitude: number | null;
  /** Position relevée par le téléphone : prioritaire sur l'adresse géocodée et le centre du quartier. */
  positionGps: { latitude: number; longitude: number } | null;
  adresse: string;
  pointRepere: string;
  surface: string;
  etage: string;
  nbChambres: number;
  nbCuisines: number;
  nbSalons: number;
  nbSdb: number;
  nbWc: number;
  prix: string;
  caution: string;
  frequence: string;
  chargesIncluses: boolean;
  disponibleLe: string;
  meuble: boolean;
  fumeurs: boolean;
  animaux: boolean;
  parking: boolean;
  ascenseur: boolean;
  equipementIds: string[];
  meubleIds: string[];
  champsValeurs: Record<string, string>;
  photosExistantes: string[];
  nouvellesPhotos: PhotoLocale[];
  /** Index de la photo de couverture parmi les nouvelles photos (sans photo existante). */
  couverture: number;
  videoExistante: string | null;
  video: PhotoLocale | null;
}

const VALEURS_INITIALES: AnnonceValeurs = {
  typeLogement: null, usage: null, capaciteAccueil: "", statutBien: null, titre: "", description: "",
  pays: null, region: null, ville: null, quartier: null, latitude: null, longitude: null, positionGps: null, adresse: "", pointRepere: "",
  surface: "", etage: "", nbChambres: 0, nbCuisines: 0, nbSalons: 0, nbSdb: 0, nbWc: 0,
  prix: "", caution: "", frequence: "mensuel", chargesIncluses: false, disponibleLe: "",
  meuble: false, fumeurs: false, animaux: false, parking: false, ascenseur: false,
  equipementIds: [], meubleIds: [], champsValeurs: {},
  photosExistantes: [], nouvellesPhotos: [], couverture: 0, videoExistante: null, video: null,
};

// Champs « système » qu'un type de logement peut ne pas autoriser (voir Champ.cleSysteme).
const CLES_NUMERIQUES = ["nbChambres", "nbCuisines", "nbSalons", "nbSdb", "nbWc"] as const;
const CLES_BOOLEENNES = ["meuble", "parking", "ascenseur", "fumeurs", "animaux"] as const;

const nombreOuNull = (valeur: string): number | null => {
  const texte = valeur.replace(/\s/g, "");
  if (!texte) return null;
  const nombre = Number(texte);
  return Number.isFinite(nombre) ? nombre : null;
};

/** Fréquence connue du schéma serveur, quelle que soit la casse enregistrée. */
const frequenceValide = (frequence: string | null): string => {
  const valeur = frequence?.toLowerCase() ?? "";
  return FREQUENCES.some((f) => f.value === valeur) ? valeur : VALEURS_INITIALES.frequence;
};

/** Valeurs du formulaire tirées d'un bien enregistré (hors listes de référence). */
const valeursDepuisBien = (bien: Bien): Partial<AnnonceValeurs> => ({
  titre: bien.titre ?? "",
  usage: bien.usage,
  capaciteAccueil: bien.capaciteAccueil ? String(bien.capaciteAccueil) : "",
  description: bien.description ?? "",
  latitude: bien.latitude,
  longitude: bien.longitude,
  adresse: bien.adresse ?? "",
  pointRepere: bien.pointRepere ?? "",
  surface: bien.surface ? String(bien.surface) : "",
  etage: bien.etage != null ? String(bien.etage) : "",
  nbChambres: bien.nbChambres ?? 0,
  nbCuisines: bien.nbCuisines ?? 0,
  nbSalons: bien.nbSalons ?? 0,
  nbSdb: bien.nbSdb ?? 0,
  nbWc: bien.nbWc ?? 0,
  prix: bien.prix ? String(bien.prix) : "",
  caution: bien.caution ? String(bien.caution) : "",
  frequence: frequenceValide(bien.frequencePaiement),
  disponibleLe: bien.disponibleLe?.split("T")[0] ?? "",
  chargesIncluses: bien.chargesIncluses,
  meuble: bien.meuble,
  fumeurs: bien.fumeurs,
  animaux: bien.animaux,
  parking: bien.parking,
  ascenseur: bien.ascenseur,
  equipementIds: bien.equipements?.map((e) => e.equipementId) ?? [],
  meubleIds: bien.meubles?.map((m) => m.meubleId) ?? [],
  champsValeurs: Object.fromEntries((bien.champsValeurs ?? []).map((cv) => [cv.champId, cv.valeur])),
  photosExistantes: bien.photos ?? [],
  videoExistante: bien.videoUrl,
});

export function useAnnonceForm() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editId = searchParams.get("edit");

  const { data: bienAModifier } = useBienById(editId ?? "");
  const { data: brouillon, isFetched: brouillonCharge } = useBrouillonBien(!editId);
  const source = editId ? bienAModifier : brouillon ?? undefined;

  const types = useTypeLogements();
  const statuts = useStatutsBien();
  const paysListe = usePays();
  const { mutateAsync: creerBien, isPending: envoiEnCours } = useCreateBien();
  const enregistrement = useEnregistrerBrouillon();
  const { data: bailActif } = useBailActif(editId ?? "");

  const [v, setV] = useState<AnnonceValeurs>(VALEURS_INITIALES);
  const maj = useCallback((partiel: Partial<AnnonceValeurs>) => setV((prec) => ({ ...prec, ...partiel })), []);
  const majChamp = <K extends keyof AnnonceValeurs>(cle: K, valeur: AnnonceValeurs[K]) =>
    setV((prec) => ({ ...prec, [cle]: valeur }));

  const regions = useRegions(v.pays?.id ?? null);
  const villes = useVillesByRegion(v.region?.id ?? null);
  const quartiers = useQuartiers(v.ville?.id ?? null);
  const champsType = useChampsForTypeLogement(v.typeLogement?.id ?? "");

  const [etape, setEtape] = useState<EtapeId>("type");
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [erreursChamps, setErreursChamps] = useState<Record<string, string>>({});
  const [brouillonId, setBrouillonId] = useState<string | null>(editId);
  const [brouillonEnregistreA, setBrouillonEnregistreA] = useState<Date | null>(null);
  const [brouillonEchec, setBrouillonEchec] = useState(false);
  const [actionEnCours, setActionEnCours] = useState<"brouillon" | "publication" | null>(null);
  const [progressionEnvoi, setProgressionEnvoi] = useState<ProgressionEnvoi | null>(null);
  const monteRef = useRef(true);
  useEffect(() => {
    monteRef.current = true;
    return () => {
      monteRef.current = false;
    };
  }, []);

  // ── Champs autorisés par le type de logement ──
  const champsSysteme = useMemo(() => {
    const cles = new Set<string>();
    for (const cfg of champsType.data ?? []) if (cfg.champ.cleSysteme) cles.add(cfg.champ.cleSysteme);
    return cles;
  }, [champsType.data]);
  const surfaceObligatoire = (champsType.data ?? []).some((c) => c.champ.cleSysteme === "surface" && c.obligatoire);
  const champsPersonnalises = useMemo(() => (champsType.data ?? []).filter((c) => !c.champ.cleSysteme), [champsType.data]);

  // ── Reprise d'un bien existant ou du brouillon en cours ──
  // Une seule reprise par bien édité, ou une seule en création : le brouillon créé
  // ensuite par l'enregistrement automatique ne doit pas écraser la saisie en cours.
  const cleReprise = editId ?? "creation";
  const initialiseRef = useRef<string | null>(null);
  const regionInitialiseeRef = useRef(false);
  const villeInitialiseeRef = useRef(false);
  const quartierInitialiseRef = useRef(false);
  useEffect(() => {
    if (initialiseRef.current === cleReprise) return;
    if (editId ? !bienAModifier : !brouillonCharge) return;
    if (types.isLoading || statuts.isLoading || paysListe.isLoading) return;
    initialiseRef.current = cleReprise;
    regionInitialiseeRef.current = !source;
    villeInitialiseeRef.current = !source;
    quartierInitialiseRef.current = !source;
    if (!source) return;
    setBrouillonId(source.id);
    maj({
      ...valeursDepuisBien(source),
      typeLogement: types.data?.find((t) => t.id === source.typeLogementId) ?? null,
      statutBien: statuts.data?.find((s) => s.id === source.statutBienId) ?? null,
      pays: paysListe.data?.find((p) => p.nom === source.pays) ?? null,
      region: null,
      ville: null,
      quartier: null,
    });
  }, [cleReprise, editId, bienAModifier, brouillonCharge, source, maj, types.isLoading, statuts.isLoading, paysListe.isLoading, types.data, statuts.data, paysListe.data]);

  useEffect(() => {
    if (!source?.region || regionInitialiseeRef.current || regions.isLoading || !regions.data) return;
    let annule = false;
    const regionEnregistree = regions.data.find((region) => region.nom === source.region);
    if (regionEnregistree) {
      maj({ region: regionEnregistree });
      regionInitialiseeRef.current = true;
      return;
    }

    // Legacy annonces stored the city name in `region`; resolve it before editing.
    const paysId = paysListe.data?.find((pays) => pays.nom === source.pays)?.id;
    if (!paysId) {
      regionInitialiseeRef.current = true;
      return;
    }
    void fetchVilles(paysId).then((villesPays) => {
      if (annule) return;
      const villeLegacy = villesPays.find((ville) => ville.nom === (source.ville || source.region));
      if (villeLegacy?.region) {
        maj({ region: regions.data?.find((region) => region.id === villeLegacy.region?.id) ?? null, ville: villeLegacy });
      }
      regionInitialiseeRef.current = true;
      villeInitialiseeRef.current = true;
    }).catch(() => {
      regionInitialiseeRef.current = true;
      villeInitialiseeRef.current = true;
    });
    return () => { annule = true; };
  }, [source, maj, regions.data, regions.isLoading, paysListe.data]);

  useEffect(() => {
    if (!source?.ville || villeInitialiseeRef.current || villes.isLoading || !villes.data?.length || v.ville) return;
    const ville = villes.data.find((x) => x.nom === source.ville);
    if (ville) {
      maj({ ville });
      villeInitialiseeRef.current = true;
    }
  }, [source, maj, villes.data, villes.isLoading, v.ville]);

  useEffect(() => {
    if (!source?.quartier || quartierInitialiseRef.current || quartiers.isLoading || !quartiers.data?.length || v.quartier) return;
    const quartier = quartiers.data.find((q) => q.nom === source.quartier);
    if (quartier) {
      maj({ quartier, latitude: quartier.latitude, longitude: quartier.longitude });
      quartierInitialiseRef.current = true;
    }
  }, [source, maj, quartiers.data, quartiers.isLoading, v.quartier]);

  // ── Modification détectée (une annonce brouillon ou rejetée doit changer avant d'être renvoyée) ──
  const comparable = JSON.stringify({ ...v, nouvellesPhotos: v.nouvellesPhotos.map((p) => p.preview), video: v.video?.preview });
  const comparableInitialRef = useRef<string | null>(null);
  useEffect(() => {
    if (initialiseRef.current && comparableInitialRef.current === null && v.typeLogement) comparableInitialRef.current = comparable;
  }, [comparable, v.typeLogement]);
  const modifie = comparableInitialRef.current !== null && comparable !== comparableInitialRef.current;

  // ── Statut de l'annonce modifiée ──
  const statutAnnonce = editId ? bienAModifier?.statutAnnonce : undefined;
  const modificationPubliee = statutAnnonce === "PUBLIE";
  const verrouilleParBail = !!editId && bailActif?.statut === "ACTIF";
  // Le brouillon automatique ne touche jamais une annonce publiée, en attente ou rejetée.
  const brouillonAutorise = !verrouilleParBail && (!editId || statutAnnonce === "BROUILLON");
  const renvoiSansModification = !!editId && (statutAnnonce === "BROUILLON" || statutAnnonce === "REJETE") && !modifie;

  // ── Changement de type : confirmation si des données deviennent incompatibles ──
  const [typeEnAttente, setTypeEnAttente] = useState<{
    type: TypeLogement;
    systeme: Set<string>;
    personnalises: Set<string>;
    equipements: Set<string>;
    meubles: Set<string>;
  } | null>(null);
  const [verificationType, setVerificationType] = useState(false);

  const choisirType = async (type: TypeLogement) => {
    if (v.typeLogement?.id === type.id) return;
    if (!v.typeLogement) return maj({ typeLogement: type });
    setVerificationType(true);
    try {
      const [champs, equipements, meubles] = await Promise.all([
        fetchChampsForTypeLogement(type.id),
        fetchEquipementsForTypeLogement(type.id),
        fetchMeublesForTypeLogement(type.id),
      ]);
      const config = {
        type,
        systeme: new Set(champs.filter((c) => c.champ.cleSysteme).map((c) => c.champ.cleSysteme as string)),
        personnalises: new Set(champs.filter((c) => !c.champ.cleSysteme).map((c) => c.champId)),
        equipements: new Set(equipements.map((e) => e.equipementId)),
        meubles: new Set(meubles.map((m) => m.meubleId)),
      };
      const incompatible =
        (!!v.surface.trim() && !config.systeme.has("surface")) ||
        (!!v.etage.trim() && !config.systeme.has("etage")) ||
        CLES_NUMERIQUES.some((cle) => v[cle] > 0 && !config.systeme.has(cle)) ||
        CLES_BOOLEENNES.some((cle) => v[cle] && !config.systeme.has(cle)) ||
        Object.entries(v.champsValeurs).some(([id, val]) => val.trim() !== "" && !config.personnalises.has(id)) ||
        v.equipementIds.some((id) => !config.equipements.has(id)) ||
        v.meubleIds.some((id) => !config.meubles.has(id));
      if (incompatible) setTypeEnAttente(config);
      else maj({ typeLogement: type });
    } catch {
      toast.error("La compatibilité du nouveau type n'a pas pu être vérifiée. Réessayez.");
    } finally {
      setVerificationType(false);
    }
  };

  /** Change l'usage ; un type de bien qui n'est pas ouvert au nouvel usage est retiré. */
  const choisirUsage = (usage: UsageBien) => {
    if (v.usage === usage) return;
    maj({
      usage,
      typeLogement: v.typeLogement && !v.typeLogement.usages.includes(usage) ? null : v.typeLogement,
      frequence: usage === "VENTE" ? "unique" : v.frequence === "unique" ? "mensuel" : v.frequence,
    });
  };

  const confirmerChangementType = () => {
    if (!typeEnAttente) return;
    const { type, systeme, personnalises, equipements, meubles } = typeEnAttente;
    const remises: Partial<AnnonceValeurs> = {};
    if (!systeme.has("surface")) remises.surface = "";
    if (!systeme.has("etage")) remises.etage = "";
    for (const cle of CLES_NUMERIQUES) if (!systeme.has(cle)) remises[cle] = 0;
    for (const cle of CLES_BOOLEENNES) if (!systeme.has(cle)) remises[cle] = false;
    maj({
      ...remises,
      typeLogement: type,
      champsValeurs: Object.fromEntries(Object.entries(v.champsValeurs).filter(([id]) => personnalises.has(id))),
      equipementIds: v.equipementIds.filter((id) => equipements.has(id)),
      meubleIds: v.meubleIds.filter((id) => meubles.has(id)),
    });
    setTypeEnAttente(null);
  };

  // ── Validation ──
  const erreursEtape = (id: EtapeId): Record<string, string> => {
    const e: Record<string, string> = {};
    if (id === "type") {
      if (!v.usage) e.usage = "Indiquez ce que vous souhaitez faire de ce bien.";
      if (!v.typeLogement) e.type = "Choisissez le type de bien.";
    }
    if (id === "localisation") {
      if (!v.pays) e.pays = "Choisissez le pays.";
      if (!v.region) e.region = "Choisissez la région.";
      if (!v.ville) e.ville = "Choisissez la ville ou la commune.";
    }
    if (id === "caracteristiques" && surfaceObligatoire && !nombreOuNull(v.surface)) {
      e.surface = "Indiquez la surface en m².";
    }
    if (id === "caracteristiques" && v.usage === "EVENEMENTIEL" && !nombreOuNull(v.capaciteAccueil)) {
      e.capacite = "Indiquez combien de personnes la salle accueille.";
    }
    if (id === "photos" && v.photosExistantes.length + v.nouvellesPhotos.length < PHOTOS_MIN) {
      e.photos = `Ajoutez au moins ${PHOTOS_MIN} photos pour publier l'annonce.`;
    }
    if (id === "prix") {
      if (!v.statutBien) e.statut = "Indiquez si le bien est libre, loué ou en travaux.";
      if (!nombreOuNull(v.prix)) {
        e.prix = v.usage === "EVENEMENTIEL" ? "Indiquez votre tarif le plus bas en FCFA." : "Indiquez le prix en FCFA.";
      }
    }
    if (id === "recapitulatif") {
      const description = v.description.trim();
      if (!v.titre.trim()) e.titre = "Donnez un titre à l'annonce.";
      if (description.length < DESCRIPTION_MIN) {
        e.description = `Ajoutez encore ${DESCRIPTION_MIN - description.length} caractères à la description (${DESCRIPTION_MIN} minimum).`;
      } else if (description.length > DESCRIPTION_MAX) {
        e.description = `Raccourcissez la description de ${description.length - DESCRIPTION_MAX} caractères (${DESCRIPTION_MAX} maximum).`;
      }
    }
    return e;
  };

  const validerEtape = (id: EtapeId): boolean => {
    const e = erreursEtape(id);
    if (id === "caracteristiques") {
      const dynamiques = validateDynamicValues(champsPersonnalises, v.champsValeurs);
      setErreursChamps(dynamiques);
      if (Object.keys(dynamiques).length > 0) {
        setErreurs(e);
        return false;
      }
    }
    setErreurs(e);
    return Object.keys(e).length === 0;
  };

  // ── Charge utile commune au brouillon et à l'envoi ──
  const chargeUtile = (): SaveDraftPayload => ({
    id: brouillonId ?? undefined,
    titre: v.titre.trim() || undefined,
    description: v.description.trim() || undefined,
    typeLogementId: v.typeLogement?.id,
    usage: v.usage ?? undefined,
    capaciteAccueil: v.usage === "EVENEMENTIEL" ? nombreOuNull(v.capaciteAccueil) ?? undefined : undefined,
    statutBienId: v.statutBien?.id,
    pays: v.pays?.nom,
    region: v.region?.nom,
    ville: v.ville?.nom,
    quartier: v.quartier?.nom,
    adresse: v.adresse.trim() || undefined,
    pointRepere: v.pointRepere.trim() || undefined,
    latitude: v.positionGps?.latitude ?? v.quartier?.latitude ?? v.latitude,
    longitude: v.positionGps?.longitude ?? v.quartier?.longitude ?? v.longitude,
    surface: nombreOuNull(v.surface) ?? undefined,
    etage: nombreOuNull(v.etage) ?? undefined,
    nbChambres: v.nbChambres || undefined,
    nbSdb: v.nbSdb || undefined,
    nbSalons: v.nbSalons || undefined,
    nbCuisines: v.nbCuisines || undefined,
    nbWc: v.nbWc || undefined,
    meuble: v.meuble,
    fumeurs: v.fumeurs,
    animaux: v.animaux,
    parking: v.parking,
    ascenseur: v.ascenseur,
    prix: nombreOuNull(v.prix) ?? undefined,
    // Le serveur applique aussi ces règles : une vente se paie une fois, sans caution ni charges.
    frequencePaiement: v.usage === "HABITATION" ? v.frequence : v.usage === "VENTE" ? "unique" : undefined,
    chargesIncluses: v.usage === "HABITATION" ? v.chargesIncluses : false,
    caution: v.usage === "VENTE" ? undefined : nombreOuNull(v.caution) ?? undefined,
    // Une salle tient sa date « Disponible le » depuis la gestion de sa disponibilité.
    disponibleLe: v.usage === "EVENEMENTIEL" ? undefined : v.disponibleLe || undefined,
    equipementIds: v.equipementIds,
    meubles: v.meubleIds.map((meubleId) => ({ meubleId, quantite: 1 })),
    champsValeurs: Object.entries(v.champsValeurs)
      .filter(([, valeur]) => valeur.trim() !== "")
      .map(([champId, valeur]) => ({ champId, valeur })),
    existingPhotos: v.photosExistantes,
    existingVideoUrl: v.videoExistante,
  });

  // ── Brouillon automatique à chaque changement d'étape ──
  const enregistrerBrouillon = () => {
    if (!brouillonAutorise || enregistrement.isPending || !v.typeLogement) return;
    enregistrement.mutate(chargeUtile(), {
      onSuccess: (bien) => {
        setBrouillonId(bien.id);
        setBrouillonEnregistreA(new Date());
        setBrouillonEchec(false);
      },
      onError: () => setBrouillonEchec(true),
    });
  };

  const allerA = (cible: EtapeId) => {
    const indexCible = ETAPES.findIndex((e) => e.id === cible);
    const indexActuel = ETAPES.findIndex((e) => e.id === etape);
    if (indexCible > indexActuel && !validerEtape(etape)) return;
    enregistrerBrouillon();
    setErreurs({});
    setEtape(cible);
    window.scrollTo({ top: 0 });
  };

  const indexEtape = ETAPES.findIndex((e) => e.id === etape);
  const suivante = () => indexEtape < ETAPES.length - 1 && allerA(ETAPES[indexEtape + 1].id);
  const precedente = () => indexEtape > 0 && allerA(ETAPES[indexEtape - 1].id);

  // ── Envoi ──
  const coordonneesGeocodees = async (): Promise<[number, number] | null> => {
    const jeton = import.meta.env.VITE_MAPBOX_TOKEN;
    if (!v.adresse.trim() || !jeton) return null;
    const requete = [v.adresse.trim(), v.quartier?.nom, v.ville?.nom, v.pays?.nom].filter(Boolean).join(", ");
    try {
      const reponse = await fetch(
        `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(requete)}.json?access_token=${jeton}&limit=1`,
      );
      const data = await reponse.json();
      const centre = data.features?.[0]?.center;
      return centre ? [centre[1], centre[0]] : null;
    } catch {
      // Sans géocodage, on garde les coordonnées du quartier.
      return null;
    }
  };

  // ── Géolocalisation : remplit pays, région et quartier depuis la position du téléphone ──
  const [geolocalisation, setGeolocalisation] = useState<{ enCours: boolean; erreur: string | null }>({ enCours: false, erreur: null });
  const utiliserMaPosition = () => {
    if (!("geolocation" in navigator)) {
      setGeolocalisation({ enCours: false, erreur: "Votre navigateur ne permet pas la géolocalisation. Choisissez le lieu dans les listes." });
      return;
    }
    setGeolocalisation({ enCours: true, erreur: null });
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const quartier = await fetchQuartierProche(coords.latitude, coords.longitude);
          const { pays, region, ...ville } = quartier.ville;
          maj({
            pays,
            region: region ?? null,
            ville,
            quartier,
            latitude: quartier.latitude,
            longitude: quartier.longitude,
            positionGps: { latitude: coords.latitude, longitude: coords.longitude },
          });
          setGeolocalisation({ enCours: false, erreur: null });
        } catch (erreur) {
          const horsZone = isAxiosError(erreur) && erreur.response?.status === 404;
          setGeolocalisation({
            enCours: false,
            erreur: horsZone
              ? "Aucun quartier connu près de votre position. Choisissez le lieu dans les listes."
              : "Le lieu n'a pas pu être trouvé. Vérifiez votre connexion ou choisissez-le dans les listes.",
          });
        }
      },
      (erreur) => {
        setGeolocalisation({
          enCours: false,
          erreur:
            erreur.code === erreur.PERMISSION_DENIED
              ? "La localisation est refusée. Autorisez-la dans votre navigateur, ou choisissez le lieu dans les listes."
              : "Votre position n'a pas pu être obtenue. Réessayez, ou choisissez le lieu dans les listes.",
        });
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };

  /** Suit le traitement en arrière-plan jusqu'à sa fin ; lève EchecTraitementMedias s'il échoue. */
  const suivreTraitement = async (traitementId: string) => {
    const limite = Date.now() + DUREE_MAX_SUIVI_MS;
    while (monteRef.current && Date.now() < limite) {
      const traitement = await fetchTraitementMedias(traitementId);
      if (traitement.etat === "termine") return;
      if (traitement.etat === "echec") {
        throw new EchecTraitementMedias(traitement.erreur ?? "Les photos ou la vidéo n'ont pas pu être enregistrées.");
      }
      const { faits = 0, total = 1, etape = "photos" } = traitement.progression ?? {};
      setProgressionEnvoi({
        phase: etape,
        pourcent: Math.round((faits / Math.max(total, 1)) * 100),
        libelle: libelleTraitement(traitement),
        nouvelleTentative: traitement.nouvelleTentative,
      });
      await attendre(INTERVALLE_SUIVI_MS);
    }
    if (monteRef.current) {
      throw new EchecTraitementMedias("Le traitement prend plus de temps que prévu. Retrouvez l'annonce dans « Mes biens » dans quelques minutes.");
    }
  };

  const envoyer = async (commeBrouillon: boolean) => {
    if (!commeBrouillon) {
      const invalide = ETAPES_VALIDEES.find((id) => !validerEtape(id));
      if (invalide) {
        setEtape(invalide);
        toast.error("Une information manque. Complétez l'étape affichée.");
        return;
      }
    }
    setActionEnCours(commeBrouillon ? "brouillon" : "publication");
    try {
      const payload = chargeUtile();
      const coordonnees = v.positionGps ? null : await coordonneesGeocodees();
      if (coordonnees) [payload.latitude, payload.longitude] = coordonnees;
      const photos = v.nouvellesPhotos.length
        ? [v.nouvellesPhotos[v.couverture], ...v.nouvellesPhotos.filter((_, i) => i !== v.couverture)].map((p) => p.file)
        : [];
      const video = v.video?.file ?? null;
      if (photos.length > 0 || video) {
        setProgressionEnvoi({ phase: "envoi", pourcent: 0, libelle: "Envoi des fichiers au serveur", nouvelleTentative: false });
      }
      const { traitementId } = await creerBien({
        payload: { ...payload, brouillon: commeBrouillon },
        photos,
        video,
        onEnvoi: (pourcent) =>
          setProgressionEnvoi({ phase: "envoi", pourcent, libelle: "Envoi des fichiers au serveur", nouvelleTentative: false }),
      });
      if (traitementId) await suivreTraitement(traitementId);
      if (!monteRef.current) return;
      toast.success(commeBrouillon ? "Brouillon enregistré" : "Annonce envoyée à la modération");
      navigate("/owner/biens");
    } catch (erreur) {
      toast.error(
        erreur instanceof EchecTraitementMedias
          ? erreur.message
          : messageErreurApi(erreur, "L'annonce n'a pas pu être enregistrée. Vérifiez votre connexion puis réessayez."),
      );
    } finally {
      setActionEnCours(null);
      setProgressionEnvoi(null);
    }
  };

  const libelleBrouillon = [v.typeLogement?.nom, v.quartier ? `à ${v.quartier.nom}` : null].filter(Boolean).join(" ");

  return {
    v,
    maj,
    majChamp,
    etape,
    indexEtape,
    allerA,
    suivante,
    precedente,
    erreurs,
    erreursChamps,
    setErreursChamps,
    utiliserMaPosition,
    geolocalisation,
    listes: {
      types: types.data ?? [],
      // Seuls les types que l'admin a ouverts à l'usage choisi sont proposés.
      typesDeLUsage: v.usage ? (types.data ?? []).filter((t) => t.usages.includes(v.usage as UsageBien)) : [],
      statuts: statuts.data ?? [],
      pays: paysListe.data ?? [],
      regions: regions.data ?? [],
      villes: villes.data ?? [],
      quartiers: quartiers.data ?? [],
      chargement: types.isLoading || statuts.isLoading,
      regionsChargement: regions.isLoading,
      villesChargement: villes.isLoading,
      quartiersChargement: quartiers.isLoading,
      regionsErreur: regions.isError,
      villesErreur: villes.isError,
      quartiersErreur: quartiers.isError,
      rechargerRegions: () => void regions.refetch(),
      rechargerVilles: () => void villes.refetch(),
      rechargerQuartiers: () => void quartiers.refetch(),
    },
    champsSysteme,
    surfaceObligatoire,
    champsPersonnalises,
    champsChargement: champsType.isLoading,
    choisirType,
    choisirUsage,
    /** Un bien loué ne change pas d'usage tant que son bail n'est pas terminé. */
    usageVerrouille: Boolean(bailActif) && v.usage === "HABITATION",
    verificationType,
    typeEnAttente,
    confirmerChangementType,
    annulerChangementType: () => setTypeEnAttente(null),
    envoyer,
    envoiEnCours: envoiEnCours || actionEnCours !== null,
    actionEnCours,
    progressionEnvoi,
    editId,
    statutAnnonce,
    modificationPubliee,
    verrouilleParBail,
    renvoiSansModification,
    brouillonAutorise,
    brouillonRepris: !editId && brouillonCharge && !!brouillon,
    brouillonEnregistrement: enregistrement.isPending,
    brouillonEchec,
    brouillonHeure: brouillonEnregistreA ? format(brouillonEnregistreA, "HH:mm") : null,
    libelleBrouillon,
  };
}

export type AnnonceForm = ReturnType<typeof useAnnonceForm>;
