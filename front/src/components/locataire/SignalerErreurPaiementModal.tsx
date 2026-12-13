import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { Echeance } from "@/api/bail";
import { useSignalerErreurPaiement } from "@/hooks/useLocataireEcheancier";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/FormField";
import { SheetDialog } from "@/components/ui/SheetDialog";
import { Textarea } from "@/components/ui/textarea";
import { libelleMois } from "@/components/locataire/paiementStatut";
import { formatFcfa } from "@/lib/fcfa";
import { messageErreurApi } from "@/lib/erreurApi";

// Le locataire conteste un paiement en espèces enregistré par son propriétaire (mauvais mois,
// montant ou date). Le paiement reste soldé : le propriétaire et l'administration sont prévenus.

export const MOTIF_MIN = 10;
export const MOTIF_MAX = 500;

interface SignalerErreurPaiementModalProps {
  echeance: Echeance;
  onClose: () => void;
}

export function SignalerErreurPaiementModal({ echeance, onClose }: SignalerErreurPaiementModalProps) {
  const [motif, setMotif] = useState("");
  const [tentative, setTentative] = useState(false);
  const signaler = useSignalerErreurPaiement();

  const longueur = motif.trim().length;
  const erreur =
    tentative && longueur < MOTIF_MIN ? `Décrivez l'erreur en au moins ${MOTIF_MIN} caractères.` : undefined;

  const envoyer = () => {
    setTentative(true);
    if (longueur < MOTIF_MIN) return;
    signaler.mutate(
      { echeanceId: echeance.id, motif: motif.trim() },
      {
        onSuccess: () => {
          toast.success("Erreur signalée. Votre propriétaire a été prévenu.");
          onClose();
        },
        onError: (error) => toast.error(messageErreurApi(error, "Le signalement n'a pas pu être envoyé. Réessayez.")),
      },
    );
  };

  return (
    <SheetDialog
      open
      onOpenChange={(ouvert) => !ouvert && onClose()}
      title="Signaler une erreur"
      description={`${libelleMois(echeance.dateEcheance)}, ${formatFcfa(echeance.montant)} en espèces, enregistré par votre propriétaire.`}
    >
      <form
        className="space-y-5"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          envoyer();
        }}
      >
        <FormField
          label="Qu'est-ce qui ne correspond pas ?"
          help="Par exemple : montant remis différent, mauvais mois, paiement jamais effectué."
          error={erreur}
        >
          <Textarea
            value={motif}
            maxLength={MOTIF_MAX}
            onChange={(event) => setMotif(event.target.value)}
          />
        </FormField>
        <p className="text-caption text-texte2">
          Le paiement reste enregistré pendant la vérification. Votre propriétaire reçoit votre message et l'équipe Seek
          peut intervenir.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" disabled={signaler.isPending}>
            {signaler.isPending && <Loader2 aria-hidden className="animate-spin" />}
            Envoyer le signalement
          </Button>
        </div>
      </form>
    </SheetDialog>
  );
}
