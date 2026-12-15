import type { PrismaClient } from '../../src/generated/prisma/client.js';
import type { Seeder } from './seeder.interface.js';
import { faker, pick } from './utils/random.js';

const HEURE = 3600 * 1000;

/**
 * Versement des loyers : chaque propriétaire qui a encaissé un loyer par SasPay a un numéro de réception
 * vérifié, et chaque loyer encaissé a son versement. Les plus anciens sont versés (frais payés par Seek),
 * le plus récent attend encore son envoi.
 */
export class VersementSeeder implements Seeder {
  readonly name = 'VersementSeeder';

  async run(prisma: PrismaClient): Promise<void> {
    if ((await prisma.versementLoyer.count()) > 0) {
      console.log('  ℹ Versements déjà présents — étape ignorée');
      return;
    }

    const paiements = await prisma.transaction.findMany({
      where: { type: 'PAIEMENT_LOYER', statut: 'CONFIRME', modePaiement: 'SASPay', echeanceId: { not: null } },
      orderBy: { dateConfirmation: 'asc' },
      select: { id: true, proprietaireId: true, bailId: true, bienId: true, echeanceId: true, montant: true, devise: true, dateConfirmation: true },
    });
    if (paiements.length === 0) {
      console.log('  ⚠ Aucun loyer encaissé par SasPay — étape ignorée');
      return;
    }

    const proprietaires = [...new Set(paiements.map((p) => p.proprietaireId))];
    const comptes = new Map<string, { reseau: string; numero: string }>();
    for (const proprietaireId of proprietaires) {
      const reseau = pick([
        { reseau: 'wave_sn', reseauNom: 'Wave' },
        { reseau: 'orange_sn', reseauNom: 'Orange Money' },
      ] as const);
      const numero = `7${faker.string.numeric(8)}`;
      await prisma.compteVersement.create({
        data: { proprietaireId, ...reseau, pays: 'SN', numero, verifieLe: new Date(Date.now() - 200 * 24 * HEURE) },
      });
      comptes.set(proprietaireId, { reseau: reseau.reseau, numero });
    }

    const dernier = paiements[paiements.length - 1]!.id;
    for (const paiement of paiements) {
      const montant = Math.round(paiement.montant);
      const compte = comptes.get(paiement.proprietaireId)!;
      const encaisseLe = paiement.dateConfirmation ?? new Date();
      const base = {
        proprietaireId: paiement.proprietaireId,
        transactionId: paiement.id,
        bailId: paiement.bailId,
        bienId: paiement.bienId,
        echeanceIds: [paiement.echeanceId!],
        montant,
        devise: paiement.devise,
        createdAt: encaisseLe,
      };
      if (paiement.id === dernier) {
        // Versements automatiques coupés par défaut : ce loyer attend son envoi.
        await prisma.versementLoyer.create({ data: base });
        continue;
      }
      // Frais d'envoi indicatifs (1 %), payés par Seek : le propriétaire reçoit la somme due.
      const fraisSeek = Math.round(montant * 0.01);
      await prisma.versementLoyer.create({
        data: {
          ...base,
          statut: 'VERSE',
          tentatives: 0,
          reseau: compte.reseau,
          numero: compte.numero,
          payoutId: `seed-payout-${faker.string.alphanumeric(16)}`,
          envoyeLe: new Date(encaisseLe.getTime() + HEURE / 12),
          verseLe: new Date(encaisseLe.getTime() + HEURE / 6),
          montantDebite: montant + fraisSeek,
          montantRecu: montant,
          fraisSeek,
        },
      });
    }
    console.log(`  ✔ ${proprietaires.length} numéro(s) de réception et ${paiements.length} versement(s) créés`);
  }
}
