import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useVerificationStatus, useStartDiditVerification, useCancelVerification } from "@/hooks/useVerification";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/FieldError";
import { SkForm } from "@/components/ui/Skeleton";
import { StatusBadge, type StatusTone } from "@/components/ui/StatusBadge";
import { formatDateLongue } from "@/lib/dates";

type Statut = "NOT_VERIFIED" | "PENDING" | "VERIFIED" | "REJECTED";

const STATUTS: Record<Statut, { label: string; tone: StatusTone; texte: string }> = {
  NOT_VERIFIED: {
    label: "Non vérifiée",
    tone: "neutre",
    texte: "Vérifiez votre identité avec Didit pour activer le badge de confiance sur vos annonces.",
  },
  PENDING: { label: "En attente", tone: "attente", texte: "La vérification Didit est en cours. Le résultat sera actualisé automatiquement ici." },
  VERIFIED: { label: "Vérifiée", tone: "positif", texte: "Votre identité est vérifiée. Le badge de confiance est actif sur vos annonces." },
  REJECTED: { label: "Refusée", tone: "alerte", texte: "Didit n'a pas pu confirmer votre identité. Vous pouvez recommencer la vérification." },
};

/** Statut Didit pendant lequel une décision est attendue : rien à reprendre côté propriétaire. */
const STATUT_DIDIT_EN_EXAMEN = "In Review";

function FormulaireDidit({ reprise }: { reprise: boolean }) {
  const [consentement, setConsentement] = useState(false);
  const [erreur, setErreur] = useState<string>();
  const idConsentement = useId();
  const demarrer = useStartDiditVerification();

  const lancerVerification = () => {
    if (!consentement) {
      setErreur("Veuillez confirmer votre accord avant de continuer.");
      return;
    }
    setErreur(undefined);
    demarrer.mutate(true, {
      onSuccess: ({ data }) => {
        if (data.data.url) {
          window.location.assign(data.data.url);
          return;
        }
        toast.success("Votre statut de vérification a été mis à jour.");
      },
      onError: () => toast.error("Didit n'a pas pu démarrer la vérification. Réessayez dans quelques instants."),
    });
  };

  return (
    <div className="mt-6 space-y-5 border-t border-filet pt-6">
      <div className="rounded-control bg-surface p-4 text-body-m text-texte2">
        <p className="font-semibold text-encre">Vérification sécurisée par Didit</p>
        <p className="mt-1">
          {reprise
            ? "Vous reprendrez la vérification là où vous l'aviez laissée. Si elle a expiré, une nouvelle vérification démarrera."
            : "Vous serez redirigé vers Didit pour confirmer votre identité. Seek conserve le statut et la référence de session ; vos documents restent chez Didit."}
        </p>
      </div>
      <div>
        <label htmlFor={idConsentement} className="flex cursor-pointer items-start gap-3 text-body-m text-encre">
          <input
            id={idConsentement}
            type="checkbox"
            checked={consentement}
            aria-describedby={erreur ? `${idConsentement}-error` : undefined}
            onChange={(event) => {
              setConsentement(event.target.checked);
              if (event.target.checked) setErreur(undefined);
            }}
            className="mt-0.5 size-5 shrink-0 accent-baobab"
          />
          <span>
            J'accepte que Didit traite mes données et documents d'identité afin de vérifier mon identité. J'ai lu la{" "}
            <a href="https://didit.me/terms/verification-privacy-notice/" target="_blank" rel="noreferrer" className="font-semibold text-baobab underline">
              notice de confidentialité
            </a>{" "}et les{" "}
            <a href="https://didit.me/terms/identity-verification/" target="_blank" rel="noreferrer" className="font-semibold text-baobab underline">
              conditions de vérification
            </a>.
          </span>
        </label>
        {erreur && <FieldError id={`${idConsentement}-error`}>{erreur}</FieldError>}
      </div>
      <Button className="w-full sm:w-auto" onClick={lancerVerification} disabled={demarrer.isPending}>
        {demarrer.isPending ? <Loader2 aria-hidden className="animate-spin" /> : <ShieldCheck aria-hidden />}
        {demarrer.isPending ? "Préparation de la vérification…" : reprise ? "Reprendre la vérification" : "Continuer avec Didit"}
        {!demarrer.isPending && <ExternalLink aria-hidden className="size-4" />}
      </Button>
    </div>
  );
}

export default function OwnerVerification() {
  const { data: status, isLoading } = useVerificationStatus();
  const annuler = useCancelVerification();
  const statut: Statut = status?.statut ?? "NOT_VERIFIED";
  const { label, tone, texte } = STATUTS[statut];
  const didit = status?.documents?.typePiece === "DIDIT";
  const texteStatut = statut === "PENDING" && !didit
    ? "Un administrateur examine vos documents. Vous serez prévenu de sa décision."
    : texte;
  // Une vérification Didit abandonnée en cours de route reste « En attente » : le propriétaire doit pouvoir la reprendre.
  const peutReprendre = statut === "PENDING" && didit && status?.documents?.diditStatus !== STATUT_DIDIT_EN_EXAMEN;
  const peutDemarrer = statut === "NOT_VERIFIED" || statut === "REJECTED" || peutReprendre;

  const annulerDemande = () =>
    annuler.mutate(undefined, {
      onSuccess: () => toast.success("Demande annulée"),
      onError: () => toast.error("La demande n'a pas pu être annulée. Réessayez."),
    });

  return (
    <div className="max-w-3xl space-y-6">
      <header>
        <Link to="/owner/profile" className="text-body-m font-semibold text-baobab hover:underline">
          Mon profil
        </Link>
        <h1 className="mt-1 font-display text-h2 font-bold text-encre lg:text-h1">Vérification d'identité</h1>
        <p className="mt-1 text-body-l text-texte2">Une identité vérifiée rassure les locataires qui consultent vos annonces.</p>
      </header>

      {isLoading ? (
        <SkForm />
      ) : (
        <section aria-labelledby="titre-verification" className="rounded-card bg-white p-5 lg:p-6">
          <div className="grid grid-cols-[1fr_auto] items-center gap-3">
            <h2 id="titre-verification" className="font-display text-h3 font-bold text-encre">Votre dossier</h2>
            <StatusBadge tone={tone}>{label}</StatusBadge>
          </div>
          <p className="mt-3 text-body-m text-texte2">{texteStatut}</p>
          {statut === "PENDING" && status?.documents?.diditStatus && (
            <p className="mt-2 text-body-m text-texte2">Statut Didit : <span className="font-semibold text-encre">{status.documents.diditStatus}</span></p>
          )}
          {statut === "VERIFIED" && status?.verifiedAt && <p className="mt-2 text-body-m text-texte2">Vérifiée le {formatDateLongue(status.verifiedAt)}.</p>}
          {statut === "REJECTED" && status?.documents?.motifRejet && (
            <p className="mt-4 rounded-control bg-soleil-100 p-4 text-body-m text-encre"><span className="font-semibold">Motif : </span>{status.documents.motifRejet}</p>
          )}
          {statut === "PENDING" && !didit && (
            <Button variant="outline" className="mt-4 w-full sm:w-auto" onClick={annulerDemande} disabled={annuler.isPending}>
              {annuler.isPending && <Loader2 aria-hidden className="animate-spin" />}
              Annuler la demande
            </Button>
          )}
          {peutDemarrer && <FormulaireDidit reprise={peutReprendre} />}
        </section>
      )}
    </div>
  );
}
