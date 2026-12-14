import type { PrismaClient } from '../../src/generated/prisma/client.js';
import type { Seeder } from './seeder.interface.js';

/**
 * Plans d'abonnement de départ. Prix et quotas sont des valeurs d'exemple : l'admin les change
 * dans Monétisation > Plans d'abonnement. Un plan déjà présent n'est jamais modifié.
 */
const PLANS = [
  { nom: 'Essentiel', description: 'Pour un propriétaire avec quelques biens.', prix: 5_000, dureeJours: 30, quotaAnnonces: 10, ordre: 0 },
  { nom: 'Pro', description: 'Pour un portefeuille de biens qui grandit.', prix: 15_000, dureeJours: 30, quotaAnnonces: 30, ordre: 1 },
  { nom: 'Agence', description: 'Pour les agences et les gros portefeuilles.', prix: 40_000, dureeJours: 30, quotaAnnonces: 100, ordre: 2 },
] as const;

export class PlanAbonnementSeeder implements Seeder {
  readonly name = 'PlanAbonnementSeeder';

  async run(prisma: PrismaClient): Promise<void> {
    for (const plan of PLANS) {
      await prisma.planAbonnement.upsert({ where: { nom: plan.nom }, update: {}, create: plan });
    }
    console.log(`  ✔ ${PLANS.length} plans d'abonnement présents`);
  }
}
