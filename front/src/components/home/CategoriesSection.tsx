import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { PropertyIllustration } from "@/components/brand/PropertyIllustration";
import { ILLUSTRATION_TINT, illustrationForType } from "@/components/brand/illustrationKind";
import { useTypeLogements } from "@/hooks/useTypeLogements";
import { cn } from "@/lib/utils";

// « Que cherchez-vous ? » : catégories illustrées, sans compteur d'annonces.

const SKELETON_COUNT = 5;

const CategoriesSection = () => {
  const { data: types = [], isLoading, isError } = useTypeLogements();

  if (isError || (!isLoading && types.length === 0)) return null;

  return (
    <section className="py-12 lg:py-20" aria-labelledby="categories-titre">
      <div className="container">
        <h2 id="categories-titre" className="text-center text-h2 font-bold text-encre lg:text-[40px] lg:leading-[44px]">
          Que cherchez-vous ?
        </h2>
        <ul className="hide-scrollbar -mx-4 mt-6 flex snap-x gap-4 overflow-x-auto px-4 pb-1 lg:mx-0 lg:mt-8 lg:px-0">
          {isLoading
            ? Array.from({ length: SKELETON_COUNT }, (_, index) => (
                <li key={index} aria-hidden className="w-[160px] shrink-0 animate-pulse lg:w-[224px]">
                  <div className="overflow-hidden rounded-card border border-filet bg-white">
                    <div className="flex h-16 items-center justify-center px-4">
                      <div className="h-4 w-2/3 rounded-full bg-surface" />
                    </div>
                    <div className="aspect-[16/9] bg-surface" />
                  </div>
                </li>
              ))
            : types.map((type) => {
                const kind = illustrationForType(type.slug);
                return (
                  <li key={type.id} className="w-[160px] shrink-0 snap-start lg:w-[224px]">
                    <Link
                      to={`/annonces?typeLogement=${encodeURIComponent(type.slug)}`}
                      className="group block overflow-hidden rounded-card border border-filet bg-white shadow-sm transition-shadow duration-200 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      <div className="flex h-16 shrink-0 items-center justify-center px-4 py-3 text-center">
                        <p className="line-clamp-2 text-title font-bold text-encre lg:text-h3">{type.nom}</p>
                      </div>
                      <div
                        className={cn(
                          "relative aspect-[16/9] overflow-hidden",
                          ILLUSTRATION_TINT[kind] === "soleil" ? "bg-soleil-100" : "bg-surface",
                        )}
                      >
                        <div className="size-full transition-transform duration-300 ease-out group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100">
                          <PropertyIllustration kind={kind} />
                        </div>
                        <span aria-hidden className="absolute bottom-2.5 right-2.5 flex size-9 items-center justify-center rounded-full bg-white text-encre shadow-sm transition-transform duration-200 group-hover:translate-x-0.5">
                          <ArrowRight className="size-4" />
                        </span>
                      </div>
                    </Link>
                  </li>
                );
              })}
        </ul>
      </div>
    </section>
  );
};

export default CategoriesSection;
