import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Echeance } from "@/api/bail";

const signalement = vi.hoisted(() => ({ mutate: vi.fn(), isPending: false }));

vi.mock("@/hooks/useLocataireEcheancier", () => ({ useSignalerErreurPaiement: () => signalement }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { SignalerErreurPaiementModal } from "./SignalerErreurPaiementModal";

const echeance: Echeance = {
  id: "ech-1",
  bailId: "bail-1",
  bienId: "bien-1",
  dateEcheance: "2026-09-05T00:00:00.000Z",
  montant: 50000,
  statut: "PAYE",
  sourceEnregistrement: "PROPRIETAIRE",
  confirmeParProprietaire: true,
  confirmeParLocataire: false,
};

const champ = () => screen.getByLabelText(/qu'est-ce qui ne correspond pas/i);
const envoyer = () => fireEvent.click(screen.getByRole("button", { name: /envoyer le signalement/i }));

beforeEach(() => {
  signalement.mutate.mockReset();
});

describe("fenêtre de signalement d'une erreur de paiement", () => {
  it("demande une description d'au moins 10 caractères avant d'envoyer", () => {
    render(<SignalerErreurPaiementModal echeance={echeance} onClose={vi.fn()} />);

    fireEvent.change(champ(), { target: { value: "  faux  " } });
    envoyer();

    expect(signalement.mutate).not.toHaveBeenCalled();
    expect(screen.getByText(/au moins 10 caractères/i)).toBeInTheDocument();
  });

  it("envoie le motif sans les espaces superflus", () => {
    render(<SignalerErreurPaiementModal echeance={echeance} onClose={vi.fn()} />);

    fireEvent.change(champ(), { target: { value: "  J'ai remis 40 000 FCFA seulement.  " } });
    envoyer();

    expect(signalement.mutate).toHaveBeenCalledWith(
      { echeanceId: "ech-1", motif: "J'ai remis 40 000 FCFA seulement." },
      expect.anything(),
    );
  });
});
