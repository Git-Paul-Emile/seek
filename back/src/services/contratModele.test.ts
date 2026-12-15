import { describe, expect, it } from "vitest";
import { champsContrat, dureeBail, genererContenuContrat, modeleContrat } from "./contratModele.js";

const DONNEES = {
  bail: {
    typeBail: "Commercial",
    dateDebutBail: new Date("2027-01-01T00:00:00Z"),
    dateFinBail: new Date("2027-12-31T00:00:00Z"),
    montantLoyer: 250_000,
    montantCaution: 500_000,
    frequencePaiement: "mensuel",
  },
  locataire: { nom: "Ndiaye", prenom: "Awa", situationProfessionnelle: "Commerçante" },
  proprietaire: { nom: "Diallo", prenom: "Mamadou" },
  bien: { adresse: "Rue 10", quartier: "Sacré-Cœur 3", ville: "Dakar" },
  dateSignature: new Date("2026-12-15T09:00:00Z"),
};

describe("modeleContrat", () => {
  it("choisit le modèle du type de bail, et l'habitation pour un type inconnu", () => {
    expect(modeleContrat("Commercial").modele).toBe("contrat-commercial");
    expect(modeleContrat("mixte").modele).toBe("contrat-mixte");
    expect(modeleContrat(null).modele).toBe("contrat-habitation");
    expect(modeleContrat("Saisonnier").modele).toBe("contrat-habitation");
  });
});

describe("dureeBail", () => {
  it("écrit la durée en années et mois", () => {
    expect(dureeBail(new Date("2027-01-01Z"), new Date("2027-12-31Z"))).toBe("1 an");
    expect(dureeBail(new Date("2027-01-01Z"), new Date("2028-06-30Z"))).toBe("1 an et 6 mois");
    expect(dureeBail(new Date("2027-01-01Z"), null)).toBe("durée indéterminée");
  });
});

describe("champsContrat", () => {
  it("remplit les champs du modèle à partir du bail", () => {
    const champs = champsContrat(DONNEES);
    expect(champs).toMatchObject({
      "bailleur.nom": "Mamadou Diallo",
      "locataire.nom": "Awa Ndiaye",
      "locataire.profession": "Commerçante",
      "bien.ville": "Dakar",
      "bail.duree": "1 an",
      "bail.date_debut": "01/01/2027",
      "bail.date_fin": "31/12/2027",
      "bail.loyer_mensuel": "250 000",
      "bail.caution": "500 000",
      "bail.periodicite": "chaque mois",
      "bail.date_signature": "15/12/2026",
    });
  });
});

describe("genererContenuContrat", () => {
  it("fige le modèle, sa version et les champs dans un JSON", () => {
    const { titre, contenu } = genererContenuContrat(DONNEES);
    expect(titre).toBe("Contrat de location (usage commercial)");
    expect(JSON.parse(contenu)).toMatchObject({ format: "seek-svg", modele: "contrat-commercial", version: 1 });
  });
});
