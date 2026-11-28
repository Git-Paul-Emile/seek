import type { PrismaClient } from '../../src/generated/prisma/client.js';
import type { Seeder } from './seeder.interface.js';
import { REGIONS_SENEGAL } from './data/localites-senegal.data.js';

const CODE_PAYS_SENEGAL = 'SN';

/** Adds the verified initial neighborhood/locality selection without deleting existing data. */
export class QuartierSeeder implements Seeder {
  readonly name = 'QuartierSeeder';

  async run(prisma: PrismaClient): Promise<void> {
    const pays = await prisma.pays.findUnique({ where: { code: CODE_PAYS_SENEGAL } });
    if (!pays) throw new Error(`QuartierSeeder : pays "${CODE_PAYS_SENEGAL}" introuvable.`);

    const nomsVilles = REGIONS_SENEGAL.flatMap((region) => region.villes.map((ville) => ville.nom));
    const villes = await prisma.ville.findMany({
      where: { paysId: pays.id, nom: { in: nomsVilles } },
      select: { id: true, nom: true },
    });
    const idParNom = new Map(villes.map((ville) => [ville.nom, ville.id]));
    let totalInsere = 0;
    const villesIntrouvables: string[] = [];

    for (const region of REGIONS_SENEGAL) {
      for (const ville of region.villes) {
        if (!ville.quartiers?.length) continue;
        const villeId = idParNom.get(ville.nom);
        if (!villeId) {
          villesIntrouvables.push(ville.nom);
          continue;
        }
        const resultat = await prisma.quartier.createMany({
          data: ville.quartiers.map((nom) => ({ nom, villeId, latitude: null, longitude: null })),
          skipDuplicates: true,
        });
        totalInsere += resultat.count;
      }
    }

    const total = await prisma.quartier.count();
    console.log(`  ✔ ${totalInsere} localités insérées → ${total} quartiers/localités en base`);
    if (villesIntrouvables.length) console.warn(`  ⚠ Villes introuvables : ${villesIntrouvables.join(', ')}`);
  }
}
