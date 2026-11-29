import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

// Liste déroulante native harmonisée aux champs de recherche de l'accueil.
// Native pour conserver le sélecteur mobile et le comportement de formulaire.
export const NativeSelect = React.forwardRef<HTMLSelectElement, React.ComponentProps<"select">>(
  ({ className, children, ...props }, ref) => (
    <div className={cn("relative", className)}>
      <select
        ref={ref}
        className="h-12 w-full cursor-pointer appearance-none truncate rounded-control border border-input bg-white pl-4 pr-11 text-[16px] font-medium text-[#1F2937] transition-colors duration-hover [&>option]:bg-white [&>option]:text-[#1F2937] [&>option:checked]:bg-baobab-100 [&>option:hover]:bg-baobab-100 focus-visible:border-2 focus-visible:border-baobab focus-visible:pl-[15px] focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-surface"
        {...props}
      >
        {children}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-texte2" />
    </div>
  ),
);
NativeSelect.displayName = "NativeSelect";
