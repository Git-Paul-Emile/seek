import type { PrismaClient } from '../../src/generated/prisma/client.js';
import type { Seeder } from './seeder.interface.js';
import { REGIONS_SENEGAL } from './data/localites-senegal.data.js';

const CODE_PAYS_SENEGAL = 'SN';

export class RegionSeeder implements Seeder {
  readonly name = 'RegionSeeder';

  async run(prisma: PrismaClient): Promise<void> {
    const pays = await prisma.pays.findUnique({ where: { code: CODE_PAYS_SENEGAL } });
    if (!pays) throw new Error(`RegionSeeder : pays "${CODE_PAYS_SENEGAL}" introuvable.`);

    for (const region of REGIONS_SENEGAL) {
      await prisma.region.upsert({
        where: { nom_paysId: { nom: region.nom, paysId: pays.id } },
        update: {},
        create: { nom: region.nom, paysId: pays.id },
      });
    }

    console.log(`  ✔ ${REGIONS_SENEGAL.length} régions disponibles pour ${pays.nom}`);
  }
}
