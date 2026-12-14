import type { PrismaClient } from '../../src/generated/prisma/client.js';
import type { Seeder } from './seeder.interface.js';
import { jourFutur } from './utils/random.js';

/** Catégories de départ : l'admin les renomme, en ajoute ou en supprime ensuite. */
const CATEGORIES = [
  'Hébergement',
  'Stockage',
  'Communication',
  'Nom de domaine',
  'Maintenance',
  'Logiciels',
  'Marketing',
  'Matériel',
] as const;

/**
 * Charges de l'exemple du cahier des charges : 47 667 FCFA par mois, 572 000 FCFA par an,
 * 4 services actifs dont 2 échéances dans les 30 jours. S'y ajoutent une dépense ponctuelle
 * du mois et un service résilié, qui ne comptent pas dans les totaux.
 */
const CHARGES = [
  { nom: 'Hébergement backend', categorie: 'Hébergement', fournisseur: 'Render', montant: 15_000, periodicite: 'MOIS', debut: -200, echeance: 10, description: "Serveur de l'API Seek." },
  { nom: 'Stockage des médias', categorie: 'Stockage', fournisseur: 'Cloudinary', montant: 10_000, periodicite: 'MOIS', debut: -200, echeance: 31, description: 'Photos et vidéos des annonces.' },
  { nom: 'Nom de domaine', categorie: 'Nom de domaine', fournisseur: 'OVHcloud', montant: 12_000, periodicite: 'ANNEE', debut: -215, echeance: 150, description: null },
  { nom: 'Service SMS', categorie: 'Communication', fournisseur: 'SendText', montant: 5_000, periodicite: 'SEMAINE', debut: -120, echeance: 5, description: 'Alertes et codes de vérification par SMS.' },
] as const;

const jour = (date: Date) => date.toISOString().slice(0, 10);

export class ChargeSeeder implements Seeder {
  readonly name = 'ChargeSeeder';

  async run(prisma: PrismaClient): Promise<void> {
    for (const [ordre, nom] of CATEGORIES.entries()) {
      await prisma.categorieCharge.upsert({ where: { nom }, update: {}, create: { nom, ordre } });
    }
    console.log(`  ✔ ${CATEGORIES.length} catégories de charges présentes`);

    if ((await prisma.charge.count()) > 0) {
      console.log('  ℹ Charges déjà présentes — étape ignorée');
      return;
    }

    const categories = new Map((await prisma.categorieCharge.findMany()).map((c) => [c.nom, c.id]));
    const admin = await prisma.admin.findFirst({ select: { id: true, email: true } });

    const creer = async (donnees: {
      nom: string;
      description: string | null;
      categorie: string;
      fournisseur: string;
      montant: number;
      periodicite: 'JOUR' | 'SEMAINE' | 'MOIS' | 'ANNEE' | 'PONCTUELLE';
      dateDebut: Date;
      prochaineEcheance: Date | null;
      statut?: 'ACTIF' | 'RESILIE';
      dateFin?: Date | null;
    }) => {
      const { categorie, ...reste } = donnees;
      const charge = await prisma.charge.create({
        data: { ...reste, statut: reste.statut ?? 'ACTIF', dateFin: reste.dateFin ?? null, categorieId: categories.get(categorie)! },
      });
      // Historique de création, comme une saisie depuis l'administration.
      await prisma.chargeHistorique.create({
        data: {
          chargeId: charge.id,
          action: charge.statut === 'RESILIE' ? 'RESILIATION' : 'CREATION',
          adminId: admin?.id ?? null,
          adminEmail: admin?.email ?? null,
          apres: {
            nom: charge.nom,
            description: charge.description,
            categorie,
            fournisseur: charge.fournisseur,
            montant: charge.montant,
            periodicite: charge.periodicite,
            dateDebut: jour(charge.dateDebut),
            prochaineEcheance: charge.prochaineEcheance ? jour(charge.prochaineEcheance) : null,
            dateFin: charge.dateFin ? jour(charge.dateFin) : null,
            statut: charge.statut,
          },
        },
      });
    };

    for (const c of CHARGES) {
      await creer({
        nom: c.nom,
        description: c.description,
        categorie: c.categorie,
        fournisseur: c.fournisseur,
        montant: c.montant,
        periodicite: c.periodicite,
        dateDebut: jourFutur(c.debut),
        prochaineEcheance: jourFutur(c.echeance),
      });
    }

    // Dépense ponctuelle de ce mois-ci : montant réel, hors des totaux récurrents.
    const debutMois = jourFutur(0);
    debutMois.setUTCDate(1);
    await creer({
      nom: 'Campagne publicitaire de lancement',
      description: 'Publicité sur les réseaux sociaux.',
      categorie: 'Marketing',
      fournisseur: 'Meta',
      montant: 25_000,
      periodicite: 'PONCTUELLE',
      dateDebut: debutMois,
      prochaineEcheance: null,
    });

    // Service résilié le mois dernier : conservé avec son historique, plus compté.
    await creer({
      nom: 'Envoi des e-mails',
      description: 'Remplacé par le serveur SMTP.',
      categorie: 'Communication',
      fournisseur: 'Brevo',
      montant: 8_000,
      periodicite: 'MOIS',
      dateDebut: jourFutur(-240),
      prochaineEcheance: jourFutur(-30),
      statut: 'RESILIE',
      dateFin: jourFutur(-30),
    });

    console.log(`  ✔ ${CHARGES.length + 2} charges créées`);
  }
}
