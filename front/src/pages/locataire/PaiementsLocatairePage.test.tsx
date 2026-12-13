import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Echeance, StatutPaiement } from "@/api/bail";

const paiement = vi.hoisted(() => ({
  mutate: vi.fn(),
  isPending: false,
  variables: undefined as { echeanceId: string; nombreMois?: number } | undefined,
}));
const echeancier = vi.hoisted(() => ({ data: [] as Echeance[] }));

vi.mock("@/context/LocataireAuthContext", () => ({
  useLocataireAuth: () => ({ locataire: { email: "awa@test.sn", bails: [] } }),
}));
vi.mock("@/components/locataire/bailEnCours", () => ({
  trouverBailEnCours: () => ({ id: "bail-1", bien: { titre: "Studio Almadies" }, dateDebutBail: "2026-01-01" }),
}));
vi.mock("@/hooks/useLocataireEcheancier", () => ({
  useLocataireEcheancier: () => ({ data: echeancier.data, isLoading: false }),
  useInitierPaiementMobileMoney: () => paiement,
  useSignalerErreurPaiement: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/useBail", () => ({ useConfirmerPaiementEspeces: () => ({ mutate: vi.fn(), isPending: false }) }));
vi.mock("@/hooks/useSuiviRetourPaiement", () => ({ useSuiviRetourPaiement: () => false }));
vi.mock("@/components/locataire/useQuittancesTelechargement", () => ({
  useQuittancesTelechargement: () => ({ disponible: () => false, isZipping: false, toutTelecharger: vi.fn(), ouvrir: vi.fn(), telecharger: vi.fn() }),
}));
vi.mock("@/components/locataire/LocatairePayModal", () => ({ default: () => null }));

import PaiementsLocatairePage from "./PaiementsLocatairePage";

const annee = new Date().getFullYear();
const echeance = (id: string, mois: number, statut: StatutPaiement): Echeance => ({
  id,
  bailId: "bail-1",
  bienId: "bien-1",
  dateEcheance: new Date(Date.UTC(annee, mois, 5)).toISOString(),
  montant: 50000,
  statut,
  confirmeParProprietaire: false,
  confirmeParLocataire: false,
});

const afficher = () =>
  render(
    <MemoryRouter>
      <PaiementsLocatairePage />
    </MemoryRouter>,
  );

const ligneDuMois = (mois: string) => screen.getByText(mois).closest("li") as HTMLElement;

beforeEach(() => {
  paiement.mutate.mockReset();
  paiement.isPending = false;
  paiement.variables = undefined;
  echeancier.data = [echeance("sept", 8, "EN_RETARD"), echeance("oct", 9, "EN_RETARD"), echeance("nov", 10, "A_VENIR")];
});

describe("page des paiements du locataire", () => {
  it("ne propose de payer en ligne que le plus ancien loyer à régler", () => {
    afficher();

    expect(within(ligneDuMois(`Septembre ${annee}`)).getByRole("button", { name: /payer en ligne/i })).toBeInTheDocument();
    expect(within(ligneDuMois(`Octobre ${annee}`)).queryByRole("button", { name: /payer en ligne/i })).not.toBeInTheDocument();
    expect(within(ligneDuMois(`Octobre ${annee}`)).getByText(`Après septembre ${annee}`)).toBeInTheDocument();
  });

  it("propose de régler tous les loyers en retard en une fois", () => {
    afficher();

    fireEvent.click(screen.getByRole("button", { name: "Payer les 2 loyers en ligne" }));

    expect(paiement.mutate).toHaveBeenCalledWith({ echeanceId: "sept", nombreMois: 2 }, expect.anything());
  });

  it("n'affiche le chargement que sur le bouton cliqué", () => {
    paiement.isPending = true;
    paiement.variables = { echeanceId: "sept", nombreMois: 1 };
    afficher();

    expect(within(ligneDuMois(`Septembre ${annee}`)).getByRole("button", { name: /redirection/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Payer les 2 loyers en ligne" })).toBeDisabled();
    expect(screen.getAllByText(/redirection/i)).toHaveLength(1);
  });

  it("propose de signaler une erreur sur un paiement enregistré par le propriétaire, et seulement celui-là", () => {
    echeancier.data = [
      { ...echeance("sept", 8, "PAYE"), sourceEnregistrement: "PROPRIETAIRE", modePaiement: "Espèces", datePaiement: `${annee}-09-06` },
      { ...echeance("oct", 9, "PAYE"), sourceEnregistrement: "SASPAY", datePaiement: `${annee}-10-06` },
    ];
    afficher();

    expect(within(ligneDuMois(`Septembre ${annee}`)).getByRole("button", { name: /signaler une erreur/i })).toBeInTheDocument();
    expect(within(ligneDuMois(`Octobre ${annee}`)).queryByRole("button", { name: /signaler une erreur/i })).not.toBeInTheDocument();
  });

  it("indique qu'une erreur a déjà été signalée au lieu de reproposer le bouton", () => {
    echeancier.data = [
      {
        ...echeance("sept", 8, "PAYE"),
        sourceEnregistrement: "PROPRIETAIRE",
        datePaiement: `${annee}-09-06`,
        erreurSignalee: { motif: "Montant remis différent", date: `${annee}-09-07T10:00:00.000Z` },
      },
    ];
    afficher();

    const ligne = ligneDuMois(`Septembre ${annee}`);
    expect(within(ligne).queryByRole("button", { name: /signaler une erreur/i })).not.toBeInTheDocument();
    expect(within(ligne).getByText(/erreur signalée le/i)).toBeInTheDocument();
  });
});
