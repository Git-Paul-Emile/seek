import { Loader2, Smartphone } from "lucide-react";
import type { Echeance } from "@/api/bail";
import { Button } from "@/components/ui/button";
import { formatFcfa } from "@/lib/fcfa";
import { libelleMois } from "./paiementStatut";

// Plusieurs loyers en retard : on propose de tous les régler en une seule page de paiement.

interface BandeauLoyersEnRetardProps {
  retards: Echeance[];
  enCours: boolean;
  desactive: boolean;
  onPayer: () => void;
}

export function BandeauLoyersEnRetard({ retards, enCours, desactive, onPayer }: BandeauLoyersEnRetardProps) {
  const premier = retards[0];
  const dernier = retards[retards.length - 1];
  if (!premier || !dernier || retards.length < 2) return null;
  const total = retards.reduce((somme, echeance) => somme + echeance.montant, 0);

  return (
    <section
      aria-labelledby="titre-retards"
      className="grid gap-4 rounded-card bg-soleil-100 p-5 sm:grid-cols-[1fr_auto] sm:items-center"
    >
      <div>
        <h2 id="titre-retards" className="text-title font-semibold text-encre">
          {retards.length} loyers en retard
        </h2>
        <p className="text-body-m text-encre">
          De {libelleMois(premier.dateEcheance).toLowerCase()} à {libelleMois(dernier.dateEcheance).toLowerCase()}, soit{" "}
          <span className="font-semibold tabular-nums">{formatFcfa(total)}</span>. Réglez-les en une seule fois.
        </p>
      </div>
      <Button onClick={onPayer} disabled={desactive}>
        {enCours ? <Loader2 aria-hidden className="animate-spin" /> : <Smartphone aria-hidden />}
        {enCours ? "Redirection…" : `Payer les ${retards.length} loyers en ligne`}
      </Button>
    </section>
  );
}
