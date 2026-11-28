import type { PrismaClient } from '../../src/generated/prisma/client.js';
import type { Seeder } from './seeder.interface.js';
import { REGIONS_SENEGAL } from './data/localites-senegal.data.js';
import { VILLES_SENEGAL } from './data/villes-senegal.data.js';

const CODE_PAYS_SENEGAL = 'SN';

/** Seeds the initial city/commune selection under its administrative region. */
export class VilleSeeder implements Seeder {
  readonly name = 'VilleSeeder';

  async run(prisma: PrismaClient): Promise<void> {
    const pays = await prisma.pays.findUnique({ where: { code: CODE_PAYS_SENEGAL } });
    if (!pays) throw new Error(`VilleSeeder : pays "${CODE_PAYS_SENEGAL}" introuvable.`);

    const avant = await prisma.ville.count({ where: { paysId: pays.id } });
    let traitees = 0;

    for (const regionData of REGIONS_SENEGAL) {
      const region = await prisma.region.findUnique({
        where: { nom_paysId: { nom: regionData.nom, paysId: pays.id } },
      });
      if (!region) throw new Error(`VilleSeeder : région "${regionData.nom}" introuvable.`);

      for (const villeData of regionData.villes) {
        const coordonnees = VILLES_SENEGAL.find(
          (candidate) => candidate.nom === villeData.nom && candidate.region === regionData.nom,
        );
        await prisma.ville.upsert({
          where: { nom_paysId: { nom: villeData.nom, paysId: pays.id } },
          update: {
            regionId: region.id,
            ...(coordonnees ? { latitude: coordonnees.latitude, longitude: coordonnees.longitude } : {}),
          },
          create: {
            nom: villeData.nom,
            paysId: pays.id,
            regionId: region.id,
            latitude: coordonnees?.latitude,
            longitude: coordonnees?.longitude,
          },
        });
        traitees += 1;
      }
    }

    const total = await prisma.ville.count({ where: { paysId: pays.id } });
    console.log(`  ✔ ${total - avant} villes créées, ${traitees - (total - avant)} mises à jour / ${total} au total pour ${pays.nom}`);
  }
}
