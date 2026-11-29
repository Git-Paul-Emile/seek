import { cn } from "@/lib/utils";

// Les états restent lisibles par leur libellé et une couleur de texte discrète,
// sans pastille, fond ni icône.
export type StatusTone = "positif" | "attente" | "alerte" | "arret" | "neutre" | "premium";

const TONES: Record<StatusTone, string> = {
  positif: "text-baobab",
  attente: "text-[#8A6100]",
  alerte: "text-encre",
  arret: "text-encre",
  neutre: "text-texte2",
  premium: "text-[#8A6100]",
};

interface StatusBadgeProps {
  tone: StatusTone;
  children: React.ReactNode;
  size?: "sm" | "md";
  className?: string;
}

export function StatusBadge({ tone, children, size = "md", className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center whitespace-nowrap font-semibold",
        size === "md" ? "text-body-m" : "text-caption",
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
