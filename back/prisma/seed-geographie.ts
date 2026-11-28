/// <reference types="node" />
import dotenv from 'dotenv';
import { PrismaClient } from '../src/generated/prisma/client.js';
import type { Seeder } from './seeders/seeder.interface.js';
import { PaysSeeder } from './seeders/pays.seeder.js';
import { RegionSeeder } from './seeders/region.seeder.js';
import { VilleSeeder } from './seeders/ville.seeder.js';
import { QuartierSeeder } from './seeders/quartier.seeder.js';

dotenv.config();

const SEEDERS: readonly Seeder[] = [
  new PaysSeeder(),
  new RegionSeeder(),
  new VilleSeeder(),
  new QuartierSeeder(),
];

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    console.log('Démarrage du seeding géographique…');
    for (const seeder of SEEDERS) {
      console.log(`• ${seeder.name}`);
      await seeder.run(prisma);
    }
    console.log('Référentiel géographique chargé.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('Échec du seeding géographique :', error);
  process.exit(1);
});
