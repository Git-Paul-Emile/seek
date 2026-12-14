import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { StatutTransaction, TypePaiement } from '../../src/generated/prisma/enums.js';
import type { Seeder } from './seeder.interface.js';
import { faker, pick, randomBool, randomInt } from './utils/random.js';

const JOUR_MS = 24 * 3600 * 1000;

/**
 * Abonnements de propriétaires, payés par SasPay, comme après une confirmation de paiement :
 * une transaction ABONNEMENT confirmée et l'abonnement qui en découle (en cours ou terminé).
 * Alimente l'admin (liste des abonnements, revenus) et le quota d'annonces des propriétaires.
 */
export class AbonnementProprietaireSeeder implements Seeder {
  readonly name = 'AbonnementProprietaireSeeder';

  async run(prisma: PrismaClient): Promise<void> {
    if ((await prisma.abonnementProprietaire.count()) > 0) {
      console.log('  ℹ Abonnements déjà présents — étape ignorée');
      return;
    }

    const [plans, proprietaires] = await Promise.all([
      prisma.planAbonnement.findMany({ where: { actif: true } }),
      prisma.proprietaire.findMany({ select: { id: true } }),
    ]);
    if (plans.length === 0 || proprietaires.length === 0) {
      console.log('  ⚠ Aucun plan ou aucun propriétaire — étape ignorée');
      return;
    }

    // Un propriétaire sur deux environ a pris un abonnement ; certains sont déjà terminés.
    const abonnes = proprietaires.filter(() => randomBool(0.5));
    for (const { id: proprietaireId } of abonnes) {
      const plan = pick(plans);
      const enCours = randomBool(0.7);
      const dateDebut = enCours
        ? new Date(Date.now() - randomInt(1, plan.dureeJours - 1) * JOUR_MS)
        : new Date(Date.now() - (plan.dureeJours + randomInt(5, 60)) * JOUR_MS);
      const dateFin = new Date(dateDebut.getTime() + plan.dureeJours * JOUR_MS);

      const transaction = await prisma.transaction.create({
        data: {
          proprietaireId,
          type: TypePaiement.ABONNEMENT,
          statut: StatutTransaction.CONFIRME,
          montant: plan.prix,
          modePaiement: 'SASPay',
          provider: 'SASPay',
          reference: faker.string.alphanumeric(12).toUpperCase(),
          dateInitiation: dateDebut,
          dateConfirmation: dateDebut,
          note: `Abonnement ${plan.nom}`,
          metadata: { plan_id: plan.id, plan_nom: plan.nom, duree_jours: plan.dureeJours, quota_annonces: plan.quotaAnnonces },
        },
      });

      await prisma.abonnementProprietaire.create({
        data: {
          proprietaireId,
          planId: plan.id,
          planNom: plan.nom,
          quotaAnnonces: plan.quotaAnnonces,
          prix: plan.prix,
          dateDebut,
          dateFin,
          transactionId: transaction.id,
        },
      });
    }
    console.log(`  ✔ ${abonnes.length} abonnement(s) propriétaire créés`);
  }
}
