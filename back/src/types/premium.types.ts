// ============================================================
// TYPES POUR LES FORMULES PREMIUM ET LE PAIEMENT
// ============================================================

export interface FormulePremium {
  id: string;
  nom: string;
  dureeJours: number;
  prix: number;
  accroche: string;
  description: string;
  idealPour: string[];
  populer: boolean; // Pour afficher un badge "Recommandée"
}

// Liste des formules premium disponibles
export const FORMULES_PREMIUM: FormulePremium[] = [
  {
    id: "boost_express",
    nom: "BOOST EXPRESS",
    dureeJours: 3,
    prix: 2000,
    accroche: "Donnez un coup d'accélérateur rapide à votre annonce !",
    description: "Idéal si vous venez de publier votre bien et souhaitez générer rapidement des vues et des contacts.",
    idealPour: ["Tester la demande", "Relancer une annonce récente", "Créer un pic de visibilité"],
    populer: false,
  },
  {
    id: "visibilite_plus",
    nom: "VISIBILITÉ PLUS",
    dureeJours: 7,
    prix: 4500,
    accroche: "Soyez parmi les premières annonces vues cette semaine !",
    description: "Votre bien apparaît en priorité pendant 7 jours pour maximiser vos chances de location ou de vente.",
    idealPour: ["Biens en zone concurrentielle", "Location rapide", "Annonce stratégique"],
    populer: false,
  },
  {
    id: "max_performance",
    nom: "MAX PERFORMANCE",
    dureeJours: 15,
    prix: 8000,
    accroche: "Doublez vos chances de trouver un locataire ou acheteur !",
    description: "Exposition prolongée + meilleure visibilité sur la plateforme.",
    idealPour: ["Exposition longue", "Meilleur positionnement", "Plus de contacts"],
    populer: true,
  },
  {
    id: "domination_totale",
    nom: "DOMINATION TOTALE",
    dureeJours: 30,
    prix: 14000,
    accroche: "Dominez les résultats de recherche pendant 1 mois !",
    description: "Votre annonce reste en haut des résultats pendant 30 jours complets.",
    idealPour: ["Exposition maximale", "Présence continue", "Absence de concurrence"],
    populer: false,
  },
];

/** Nombre maximal d'annonces mises en avant simultanément sur la page d'accueil. */
export const MAX_PLACES_MISE_EN_AVANT = 5;
