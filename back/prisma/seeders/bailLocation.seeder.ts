import type { PrismaClient } from '../../src/generated/prisma/client.js';
import {
  StatutBail,
  StatutPaiement,
  StatutContrat,
  StatutDepot,
  StatutTransaction,
  TypePaiement,
  StatutLocataire,
} from '../../src/generated/prisma/enums.js';
import type { Seeder } from './seeder.interface.js';
import { pick, randomInt, randomBool, faker } from './utils/random.js';
import { genererContenuContrat } from '../../src/services/contratModele.js';

const TARGET_COUNT = 5;
const STATUTS_PONDERES: readonly StatutBail[] = [
  ...Array(5).fill(StatutBail.ACTIF),
  StatutBail.EN_ATTENTE,
  StatutBail.EN_PREAVIS,
  StatutBail.TERMINE,
  StatutBail.RESILIE,
];

function typeBailPour(slug: string): string {
  if (['bureau', 'commerce'].includes(slug)) return 'Commercial';
  if (['appartement', 'villa', 'maison', 'studio', 'chambre'].includes(slug)) return 'Habitation';
  return 'Mixte';
}

function moisEntre(debut: Date, fin: Date): Date[] {
  const dates: Date[] = [];
  const courant = new Date(debut);
  while (courant < fin) {
    dates.push(new Date(courant));
    courant.setMonth(courant.getMonth() + 1);
  }
  return dates;
}


/** Valeurs écrites par l'application quand un loyer est soldé (paiementConfirmation et enregistrerPaiementEspeces). */
const REGLEMENT_SASPAY = { modePaiement: 'SASPay', source: 'SASPAY' } as const;
const REGLEMENT_ESPECES = { modePaiement: 'Espèces', source: 'PROPRIETAIRE' } as const;

export class BailLocationSeeder implements Seeder {
  readonly name = 'BailLocationSeeder';

  async run(prisma: PrismaClient): Promise<void> {
    const existing = await prisma.bailLocation.count();
    if (existing >= TARGET_COUNT) {
      console.log(`  ℹ ${existing} baux déjà présents — étape ignorée`);
      return;
    }

    const proprietaires = await prisma.proprietaire.findMany({
      include: {
        biens: { where: { usage: 'HABITATION' }, include: { typeLogement: true } },
        locataire: { where: { statut: StatutLocataire.ACTIF } },
      },
    });

    const eligibles = proprietaires.filter((p) => p.biens.length > 0 && p.locataire.length > 0);
    if (eligibles.length === 0) {
      console.log('  ⚠ Aucun propriétaire éligible (bien de location + locataire actif) — étape ignorée');
      return;
    }

    const now = new Date();

    for (let i = existing; i < TARGET_COUNT; i++) {
      const proprietaire = pick(eligibles);
      const bien = pick(proprietaire.biens);
      const locataire = pick(proprietaire.locataire);
      const statut = pick(STATUTS_PONDERES);
      const typeBail = typeBailPour(bien.typeLogement?.slug ?? '');

      const dureeMoisEcoules = randomInt(2, 18);
      const dateDebutBail = new Date(now);
      dateDebutBail.setMonth(dateDebutBail.getMonth() - dureeMoisEcoules);

      const estTermine = statut === StatutBail.TERMINE || statut === StatutBail.RESILIE;
      const dateFinBail = estTermine
        ? new Date(now.getTime() - randomInt(1, 60) * 24 * 3600 * 1000)
        : (randomBool(0.4) ? new Date(dateDebutBail.getTime() + 365 * 24 * 3600 * 1000) : null);

      const montantLoyer = bien.prix ? Math.round(bien.prix) : randomInt(50, 300) * 1000;
      const montantCaution = bien.caution ?? montantLoyer * 2;
      const cautionVersee = statut !== StatutBail.EN_ATTENTE;

      const bail = await prisma.bailLocation.create({
        data: {
          bienId: bien.id,
          locataireId: locataire.id,
          proprietaireId: proprietaire.id,
          typeBail,
          dateDebutBail,
          dateFinBail: dateFinBail ?? undefined,
          renouvellement: randomBool(0.3),
          montantLoyer,
          montantCaution,
          cautionVersee,
          jourLimitePaiement: randomInt(1, 10),
          delaiGrace: randomInt(3, 7),
          frequencePaiement: 'mensuel',
          statut,
          motifResiliation: statut === StatutBail.RESILIE ? 'Non-paiement répété des loyers' : undefined,
          initiePar: 'PROPRIETAIRE',
        },
      });

      // Contrat associé, sur le modèle SVG du type de bail (comme la génération réelle)
      const { titre, contenu } = genererContenuContrat({
        bail: { typeBail, dateDebutBail, dateFinBail, montantLoyer, montantCaution, frequencePaiement: 'mensuel' },
        locataire,
        proprietaire,
        bien,
        dateSignature: dateDebutBail,
      });
      await prisma.contrat.create({
        data: {
          bailId: bail.id,
          titre,
          contenu,
          statut: estTermine ? StatutContrat.ARCHIVE : StatutContrat.ACTIF,
        },
      });

      // Dépôt de caution
      if (cautionVersee) {
        await prisma.depotCaution.create({
          data: {
            bailId: bail.id,
            bienId: bien.id,
            proprietaireId: proprietaire.id,
            locataireId: locataire.id,
            montant: montantCaution,
            statut: estTermine ? StatutDepot.RESTITUE : StatutDepot.RECU,
            dateReception: dateDebutBail,
            dateRestitution: estTermine ? dateFinBail ?? undefined : undefined,
            montantRestitue: estTermine ? Math.round(montantCaution * 0.9) : undefined,
            motifRetenue: estTermine ? 'Frais de remise en état mineurs' : undefined,
          },
        });
      }

      // Échéancier de loyer
      const finEcheancier = dateFinBail ?? now;
      const echeances = moisEntre(dateDebutBail, statut === StatutBail.EN_ATTENTE ? dateDebutBail : (finEcheancier < now ? finEcheancier : now));

      // Les loyers se règlent dans l'ordre : les mois échus sont payés, sauf éventuellement les derniers.
      const nbEchus = echeances.filter((d) => d < now).length;
      const nbImpayes = Math.min(nbEchus, pick([0, 0, 0, 1, 2]));

      for (const [index, dateEcheance] of echeances.entries()) {
        const estPassee = dateEcheance < now;
        const statutPaiement = !estPassee
          ? StatutPaiement.A_VENIR
          : index >= nbEchus - nbImpayes
            ? StatutPaiement.EN_RETARD
            : StatutPaiement.PAYE;
        // Deux façons réelles de solder un loyer : en ligne par SasPay, ou en espèces saisies par le propriétaire.
        const reglement = pick([REGLEMENT_SASPAY, REGLEMENT_SASPAY, REGLEMENT_ESPECES]);
        const reference = reglement === REGLEMENT_SASPAY ? faker.string.alphanumeric(12).toUpperCase() : undefined;

        const echeance = await prisma.echeancierLoyer.create({
          data: {
            bailId: bail.id,
            bienId: bien.id,
            proprietaireId: proprietaire.id,
            locataireId: locataire.id,
            dateEcheance,
            montant: montantLoyer,
            statut: statutPaiement,
            ...(statutPaiement === StatutPaiement.PAYE
              ? {
                  datePaiement: dateEcheance,
                  modePaiement: reglement.modePaiement,
                  reference,
                  sourceEnregistrement: reglement.source,
                  // Un loyer SasPay vérifié est soldé sans confirmation ; des espèces sont saisies par le propriétaire lui-même.
                  confirmeParProprietaire: reglement === REGLEMENT_ESPECES,
                  dateConfirmation: dateEcheance,
                }
              : {}),
          },
        });

        if (statutPaiement === StatutPaiement.PAYE) {
          await prisma.quittance.create({
            data: {
              echeanceId: echeance.id,
              bailId: bail.id,
              bienId: bien.id,
              proprietaireId: proprietaire.id,
              locataireId: locataire.id,
              numero: `QT-${dateEcheance.getFullYear()}${String(dateEcheance.getMonth() + 1).padStart(2, '0')}-${bail.id.slice(0, 6)}`,
              dateGeneration: dateEcheance,
            },
          });

          await prisma.transaction.create({
            data: {
              proprietaireId: proprietaire.id,
              type: TypePaiement.PAIEMENT_LOYER,
              statut: StatutTransaction.CONFIRME,
              montant: montantLoyer,
              modePaiement: reglement.modePaiement,
              provider: reglement.modePaiement,
              reference,
              metadata: { sourceEnregistrement: reglement.source },
              dateInitiation: dateEcheance,
              dateConfirmation: dateEcheance,
              bienId: bien.id,
              bailId: bail.id,
              echeanceId: echeance.id,
              locataireId: locataire.id,
            },
          });
        }
      }

      console.log(`  ✔ Bail : ${bien.titre ?? bien.id} — ${locataire.prenom} ${locataire.nom} (${statut})`);
    }
  }

}
