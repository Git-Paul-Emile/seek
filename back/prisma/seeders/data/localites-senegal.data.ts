/**
 * Référentiel géographique de départ pour le Sénégal.
 * Les noms respectent la hiérarchie Pays → Région → Ville/Commune →
 * Quartier/Localité. Les quartiers sans coordonnées vérifiées restent sans point GPS.
 */
export interface LocaliteData {
  readonly nom: string;
  readonly quartiers?: readonly string[];
}

export interface RegionData {
  readonly nom: string;
  readonly villes: readonly LocaliteData[];
}

export const REGIONS_SENEGAL: readonly RegionData[] = [
  {
    nom: "Dakar",
    villes: [
      { nom: "Dakar", quartiers: ["Plateau", "Médina", "Fann", "Point E", "Amitié", "Gueule Tapée", "Fass", "Colobane", "Grand Dakar", "Sicap Liberté", "HLM", "Hann", "Bel-Air", "Dieuppeul", "Derklé", "Ouakam", "Ngor", "Yoff", "Mermoz", "Sacré-Cœur", "Grand Yoff", "Patte d'Oie", "Parcelles Assainies", "Cambérène"] },
      { nom: "Pikine", quartiers: ["Pikine Est", "Pikine Ouest", "Pikine Nord", "Dalifort", "Thiaroye", "Guinaw Rails Nord", "Guinaw Rails Sud"] },
      { nom: "Guédiawaye", quartiers: ["Golf Sud", "Sam Notaire", "Médina Gounass", "Ndiarème Limamoulaye", "Wakhinane Nimzatt"] },
      { nom: "Rufisque", quartiers: ["Rufisque Nord", "Rufisque Est", "Rufisque Ouest"] },
      { nom: "Keur Massar", quartiers: ["Keur Massar Nord", "Keur Massar Sud", "Yeumbeul Nord", "Yeumbeul Sud", "Malika", "Jaxaay-Parcelles"] },
    ],
  },
  {
    nom: "Thiès",
    villes: [
      { nom: "Thiès", quartiers: ["Centre-ville", "Médina Fall", "Grand Thiès", "Keur Issa", "Randoulène"] },
      { nom: "Mbour", quartiers: ["Mbour", "Saly", "Nianing", "Mballing"] },
      { nom: "Tivaouane" },
      { nom: "Joal-Fadiouth", quartiers: ["Joal", "Fadiouth"] },
      { nom: "Saly", quartiers: ["Saly Portudal", "Saly Nord", "Saly Carrefour"] },
      { nom: "Ngaparou", quartiers: ["Ngaparou"] },
      { nom: "Somone", quartiers: ["Somone"] },
    ],
  },
  {
    nom: "Diourbel",
    villes: [
      { nom: "Diourbel", quartiers: ["Centre-ville"] },
      { nom: "Touba", quartiers: ["Darou Miname", "Darou Salam", "Dianatoul Mahwa", "Darou Khoudoss", "Darou Karim", "Darou Khadim", "Guédé", "Touba Mosquée"] },
      { nom: "Mbacké", quartiers: ["Mbacké"] },
      { nom: "Bambey", quartiers: ["Centre-ville"] },
    ],
  },
  { nom: "Saint-Louis", villes: [{ nom: "Saint-Louis" }, { nom: "Richard-Toll" }, { nom: "Dagana" }, { nom: "Podor" }] },
  { nom: "Louga", villes: [{ nom: "Louga" }, { nom: "Linguère" }, { nom: "Kébémer" }] },
  { nom: "Matam", villes: [{ nom: "Matam" }, { nom: "Ourossogui" }, { nom: "Kanel" }, { nom: "Ranérou" }] },
  { nom: "Fatick", villes: [{ nom: "Fatick" }, { nom: "Foundiougne" }, { nom: "Gossas" }] },
  { nom: "Kaolack", villes: [{ nom: "Kaolack" }, { nom: "Nioro du Rip" }, { nom: "Guinguinéo" }] },
  { nom: "Kaffrine", villes: [{ nom: "Kaffrine" }, { nom: "Koungheul" }, { nom: "Birkelane" }] },
  { nom: "Tambacounda", villes: [{ nom: "Tambacounda" }, { nom: "Bakel" }, { nom: "Goudiry" }, { nom: "Koumpentoum" }] },
  { nom: "Kédougou", villes: [{ nom: "Kédougou" }, { nom: "Saraya" }, { nom: "Salémata" }] },
  { nom: "Kolda", villes: [{ nom: "Kolda" }, { nom: "Vélingara" }, { nom: "Médina Yoro Foulah" }] },
  { nom: "Sédhiou", villes: [{ nom: "Sédhiou" }, { nom: "Bounkiling" }, { nom: "Goudomp" }] },
  { nom: "Ziguinchor", villes: [{ nom: "Ziguinchor" }, { nom: "Bignona" }, { nom: "Oussouye" }, { nom: "Cap Skirring" }] },
];
