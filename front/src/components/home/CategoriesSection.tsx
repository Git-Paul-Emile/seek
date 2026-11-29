import { Link } from "react-router-dom";
import { PropertyIllustration } from "@/components/brand/PropertyIllustration";
import { illustrationForType } from "@/components/brand/illustrationKind";
import { useTypeLogements } from "@/hooks/useTypeLogements";

// « Que cherchez-vous ? » : catégories illustrées avec les images enregistrées pour chaque type.

const SKELETON_COUNT = 6;
const CATEGORIES_EN_AVANT = ["appartement", "bureau", "chambre", "commerce", "espace-evenementiel", "terrain"];

const CategoriesSection = () => {
  const { data: types = [], isLoading, isError } = useTypeLogements();
  const typesOrdonnes = [...types].sort((a, b) => {
    const indexA = CATEGORIES_EN_AVANT.indexOf(a.slug);
    const indexB = CATEGORIES_EN_AVANT.indexOf(b.slug);
    return (indexA < 0 ? CATEGORIES_EN_AVANT.length : indexA) - (indexB < 0 ? CATEGORIES_EN_AVANT.length : indexB)
      || a.nom.localeCompare(b.nom, "fr");
  });

  if (isError || (!isLoading && types.length === 0)) return null;

  return (
    <section className="pb-12 pt-8 lg:pb-16 lg:pt-10" aria-labelledby="categories-titre">
      <div className="container">
        <h2 id="categories-titre" className="text-h2 font-bold text-encre lg:text-[40px] lg:leading-[44px]">
          Que cherchez-vous ?
        </h2>
        <ul className="hide-scrollbar -mx-4 mt-6 flex snap-x gap-4 overflow-x-auto px-4 pb-2 lg:mx-0 lg:mt-8 lg:px-0">
          {isLoading
            ? Array.from({ length: SKELETON_COUNT }, (_, index) => (
                <li key={index} aria-hidden className="h-[200px] w-[220px] shrink-0 animate-pulse rounded-2xl bg-surface md:h-auto md:aspect-[8/7] md:w-[clamp(119px,calc(18.1818%_-_14.545px),204px)]">
                  <div className="size-full rounded-2xl bg-surface" />
                </li>
              ))
            : typesOrdonnes.map((type) => {
                const kind = illustrationForType(type.slug);
                return (
                  <li key={type.id} className="h-[200px] w-[220px] shrink-0 snap-start md:h-auto md:aspect-[8/7] md:w-[clamp(119px,calc(18.1818%_-_14.545px),204px)]">
                    <Link
                      to={`/annonces?typeLogement=${encodeURIComponent(type.slug)}`}
                      className="group relative block size-full overflow-hidden rounded-2xl border border-encre/10 bg-surface shadow-[0_4px_16px_rgba(0,0,0,0.08)] transition-shadow duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      <div className="absolute inset-0 transition-transform duration-300 ease-out group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100">
                        <PropertyIllustration kind={kind} />
                        {type.image && (
                          <img
                            src={type.image}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className="absolute inset-0 size-full object-cover"
                            onError={(event) => {
                              event.currentTarget.style.display = "none";
                            }}
                          />
                        )}
                      </div>
                      <div aria-hidden className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/75 via-black/35 to-transparent" />
                      <p className="absolute inset-x-3 bottom-3 line-clamp-2 text-left text-[18px] font-semibold leading-tight text-white drop-shadow-sm">
                        {type.nom}
                      </p>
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
