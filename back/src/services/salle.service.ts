import { StatusCodes } from "http-status-codes";
import { prisma } from "../config/database.js";
import { AppError } from "../utils/AppError.js";
import { FUSEAU_HORAIRE_PLATEFORME, jourLocal, jourVersDate } from "../utils/fuseauHoraire.js";
import { invalidateAnnoncesCache } from "./cache.service.js";
import type { DisponibiliteSalleInput, TarifSalleInput } from "../validators/salle.validator.js";

// Espaces événementiels : Seek affiche la salle (capacité, tarifs, disponibilité) et le visiteur
// contacte le propriétaire. Aucune réservation ni aucun paiement de salle ne passe par Seek.

const SELECT_TARIF = {
  id: true,
  libelle: true,
  mode: true,
  montant: true,
  heureDebut: true,
  heureFin: true,
  dureeMinHeures: true,
  ordre: true,
} as const;

const SELECT_SALLE = {
  id: true,
  proprietaireId: true,
  usage: true,
  capaciteAccueil: true,
  disponibiliteSalle: true,
  disponibleLe: true,
} as const;

type SalleLue = { capaciteAccueil: number | null; disponibiliteSalle: string | null; disponibleLe: Date | null };

/** Ce que le propriétaire et le visiteur voient de la salle. La date de disponibilité est un jour « AAAA-MM-JJ ». */
const presenterSalle = async (bienId: string, salle: SalleLue) => ({
  fuseauHoraire: FUSEAU_HORAIRE_PLATEFORME,
  capaciteAccueil: salle.capaciteAccueil,
  disponibilite: {
    statut: salle.disponibiliteSalle ?? "DISPONIBLE",
    disponibleLe: salle.disponibleLe ? salle.disponibleLe.toISOString().slice(0, 10) : null,
  },
  tarifs: await prisma.tarifSalle.findMany({ where: { bienId }, select: SELECT_TARIF, orderBy: { ordre: "asc" } }),
});

// ─── Propriétaire ─────────────────────────────────────────────────────────────

const assertSalleDuProprietaire = async (bienId: string, proprietaireId: string) => {
  const bien = await prisma.bien.findUnique({ where: { id: bienId }, select: SELECT_SALLE });
  if (!bien) throw new AppError("Bien introuvable", StatusCodes.NOT_FOUND);
  if (bien.proprietaireId !== proprietaireId) throw new AppError("Accès refusé", StatusCodes.FORBIDDEN);
  if (bien.usage !== "EVENEMENTIEL") {
    throw new AppError("Ce bien n'est pas proposé comme espace événementiel.", StatusCodes.BAD_REQUEST);
  }
  return bien;
};

export const getGestionSalle = async (bienId: string, proprietaireId: string) =>
  presenterSalle(bienId, await assertSalleDuProprietaire(bienId, proprietaireId));

/** Remplace la grille tarifaire. Le prix « à partir de » de l'annonce suit le tarif le plus bas. */
export const enregistrerTarifs = async (bienId: string, proprietaireId: string, tarifs: TarifSalleInput[]) => {
  await assertSalleDuProprietaire(bienId, proprietaireId);

  const resultat = await prisma.$transaction(async (tx) => {
    const existants = await tx.tarifSalle.findMany({ where: { bienId }, select: { id: true } });
    const idsExistants = new Set(existants.map((t) => t.id));
    const inconnu = tarifs.find((t) => t.id && !idsExistants.has(t.id));
    if (inconnu) throw new AppError("Tarif introuvable pour cette salle.", StatusCodes.NOT_FOUND);

    const conserves: string[] = [];
    for (const [ordre, tarif] of tarifs.entries()) {
      const donnees = {
        libelle: tarif.libelle,
        mode: tarif.mode,
        montant: tarif.montant,
        heureDebut: tarif.heureDebut,
        heureFin: tarif.heureFin,
        dureeMinHeures: tarif.mode === "HEURE" ? tarif.dureeMinHeures ?? null : null,
        ordre,
      };
      if (tarif.id) {
        await tx.tarifSalle.update({ where: { id: tarif.id }, data: donnees });
        conserves.push(tarif.id);
      } else {
        const cree = await tx.tarifSalle.create({ data: { ...donnees, bienId }, select: { id: true } });
        conserves.push(cree.id);
      }
    }
    await tx.tarifSalle.deleteMany({ where: { bienId, id: { notIn: conserves } } });

    const plusBas = tarifs.length > 0 ? Math.min(...tarifs.map((t) => t.montant)) : null;
    if (plusBas !== null) await tx.bien.update({ where: { id: bienId }, data: { prix: plusBas } });

    return tx.tarifSalle.findMany({ where: { bienId }, select: SELECT_TARIF, orderBy: { ordre: "asc" } });
  });

  invalidateAnnoncesCache();
  return resultat;
};

/** Disponible, réservée ou en maintenance ; dans ces deux derniers cas, avec la date de retour. */
export const enregistrerDisponibilite = async (bienId: string, proprietaireId: string, saisie: DisponibiliteSalleInput) => {
  await assertSalleDuProprietaire(bienId, proprietaireId);
  const bien = await prisma.bien.update({
    where: { id: bienId },
    data: {
      disponibiliteSalle: saisie.statut,
      disponibleLe: saisie.statut === "DISPONIBLE" ? null : jourVersDate(saisie.disponibleLe),
    },
    select: SELECT_SALLE,
  });
  invalidateAnnoncesCache();
  return presenterSalle(bienId, bien);
};

// ─── Public ───────────────────────────────────────────────────────────────────

/** Fiche publique d'une salle publiée : capacité, tarifs et disponibilité. */
export const getSallePublique = async (bienId: string) => {
  const bien = await prisma.bien.findUnique({
    where: { id: bienId },
    select: { ...SELECT_SALLE, statutAnnonce: true, actif: true },
  });
  if (!bien || bien.statutAnnonce !== "PUBLIE" || !bien.actif || bien.usage !== "EVENEMENTIEL") {
    throw new AppError("Salle introuvable", StatusCodes.NOT_FOUND);
  }
  return presenterSalle(bienId, bien);
};

// ─── Tâche planifiée ──────────────────────────────────────────────────────────

/** Une salle réservée ou en maintenance redevient disponible le jour fixé par le propriétaire. */
export const remettreSallesDisponibles = async () => {
  const resultat = await prisma.bien.updateMany({
    where: { disponibiliteSalle: { in: ["RESERVEE", "EN_MAINTENANCE"] }, disponibleLe: { lte: jourVersDate(jourLocal()) } },
    data: { disponibiliteSalle: "DISPONIBLE", disponibleLe: null },
  });
  if (resultat.count > 0) invalidateAnnoncesCache();
  return resultat.count;
};
