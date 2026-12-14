import type { PrismaClient } from '../../src/generated/prisma/client.js';
import type { Seeder } from './seeder.interface.js';
import { pickMany, randomInt } from './utils/random.js';

/** Heures en minutes depuis minuit ; une fin plus petite que le début finit le lendemain. */
const MODELES_TARIF = [
  { libelle: 'Soirée', mode: 'FORFAIT', heureDebut: 18 * 60, heureFin: 2 * 60, dureeMinHeures: null, base: 150_000 },
  { libelle: 'Journée', mode: 'FORFAIT', heureDebut: 8 * 60, heureFin: 18 * 60, dureeMinHeures: null, base: 120_000 },
  { libelle: 'Demi-journée', mode: 'FORFAIT', heureDebut: 8 * 60, heureFin: 13 * 60, dureeMinHeures: null, base: 70_000 },
  { libelle: "À l'heure", mode: 'HEURE', heureDebut: 8 * 60, heureFin: 22 * 60, dureeMinHeures: 2, base: 20_000 },
] as const;

/**
 * Espaces événementiels : une grille tarifaire et une capacité pour chaque salle qui n'en a pas.
 * Le prix « à partir de » de l'annonce suit le tarif le plus bas, comme dans l'application.
 */
export class SalleSeeder implements Seeder {
  readonly name = 'SalleSeeder';

  async run(prisma: PrismaClient): Promise<void> {
    const salles = await prisma.bien.findMany({
      where: { usage: 'EVENEMENTIEL', tarifsSalle: { none: {} } },
      select: { id: true, capaciteAccueil: true },
    });
    if (salles.length === 0) {
      console.log('  ℹ Toutes les salles ont déjà leurs tarifs — étape ignorée');
      return;
    }

    for (const salle of salles) {
      const capacite = salle.capaciteAccueil ?? randomInt(5, 50) * 10;
      // Une grande salle coûte plus cher : le tarif de base est ajusté à sa capacité.
      const coefficient = Math.max(0.5, capacite / 200);
      const modeles = pickMany(MODELES_TARIF, randomInt(2, MODELES_TARIF.length));
      const tarifs = modeles.map((modele, ordre) => ({
        bienId: salle.id,
        libelle: modele.libelle,
        mode: modele.mode,
        montant: Math.round((modele.base * coefficient) / 5_000) * 5_000 || 5_000,
        heureDebut: modele.heureDebut,
        heureFin: modele.heureFin,
        dureeMinHeures: modele.dureeMinHeures,
        ordre,
      }));

      await prisma.$transaction([
        prisma.tarifSalle.createMany({ data: tarifs }),
        prisma.bien.update({
          where: { id: salle.id },
          data: { capaciteAccueil: capacite, prix: Math.min(...tarifs.map((t) => t.montant)) },
        }),
      ]);
    }
    console.log(`  ✔ Tarifs créés pour ${salles.length} salle(s)`);
  }
}
