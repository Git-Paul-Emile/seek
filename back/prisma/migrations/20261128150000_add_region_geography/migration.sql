CREATE TABLE "Region" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "nom" TEXT NOT NULL,
    "paysId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Region_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Region_nom_paysId_key" ON "Region"("nom", "paysId");
CREATE INDEX "Region_paysId_idx" ON "Region"("paysId");

ALTER TABLE "Ville" ADD COLUMN "regionId" TEXT;
CREATE INDEX "Ville_regionId_idx" ON "Ville"("regionId");

INSERT INTO "Region" ("nom", "paysId", "updatedAt")
SELECT region."nom", pays."id", CURRENT_TIMESTAMP
FROM "Pays" AS pays
CROSS JOIN (VALUES
    ('Dakar'), ('Thiès'), ('Diourbel'), ('Saint-Louis'), ('Louga'), ('Matam'),
    ('Fatick'), ('Kaolack'), ('Kaffrine'), ('Tambacounda'), ('Kédougou'),
    ('Kolda'), ('Sédhiou'), ('Ziguinchor')
) AS region("nom")
WHERE pays."code" = 'SN'
ON CONFLICT ("nom", "paysId") DO NOTHING;

WITH rattachements("ville", "region") AS (
    VALUES
        ('Dakar', 'Dakar'), ('Pikine', 'Dakar'), ('Guédiawaye', 'Dakar'),
        ('Rufisque', 'Dakar'), ('Keur Massar', 'Dakar'),
        ('Thiès', 'Thiès'), ('Mbour', 'Thiès'), ('Tivaouane', 'Thiès'),
        ('Joal-Fadiouth', 'Thiès'), ('Saly', 'Thiès'), ('Ngaparou', 'Thiès'), ('Somone', 'Thiès'),
        ('Diourbel', 'Diourbel'), ('Touba', 'Diourbel'), ('Mbacké', 'Diourbel'), ('Bambey', 'Diourbel'),
        ('Saint-Louis', 'Saint-Louis'), ('Richard-Toll', 'Saint-Louis'), ('Dagana', 'Saint-Louis'), ('Podor', 'Saint-Louis'),
        ('Louga', 'Louga'), ('Linguère', 'Louga'), ('Kébémer', 'Louga'),
        ('Matam', 'Matam'), ('Ourossogui', 'Matam'), ('Kanel', 'Matam'), ('Ranérou', 'Matam'),
        ('Fatick', 'Fatick'), ('Foundiougne', 'Fatick'), ('Gossas', 'Fatick'),
        ('Kaolack', 'Kaolack'), ('Nioro du Rip', 'Kaolack'), ('Guinguinéo', 'Kaolack'),
        ('Kaffrine', 'Kaffrine'), ('Koungheul', 'Kaffrine'), ('Birkelane', 'Kaffrine'),
        ('Tambacounda', 'Tambacounda'), ('Bakel', 'Tambacounda'), ('Goudiry', 'Tambacounda'), ('Koumpentoum', 'Tambacounda'),
        ('Kédougou', 'Kédougou'), ('Saraya', 'Kédougou'), ('Salémata', 'Kédougou'),
        ('Kolda', 'Kolda'), ('Vélingara', 'Kolda'), ('Médina Yoro Foulah', 'Kolda'),
        ('Sédhiou', 'Sédhiou'), ('Bounkiling', 'Sédhiou'), ('Goudomp', 'Sédhiou'),
        ('Ziguinchor', 'Ziguinchor'), ('Bignona', 'Ziguinchor'), ('Oussouye', 'Ziguinchor'), ('Cap Skirring', 'Ziguinchor')
)
UPDATE "Ville" AS ville
SET "regionId" = region."id"
FROM rattachements
JOIN "Pays" AS pays ON pays."code" = 'SN'
JOIN "Region" AS region ON region."paysId" = pays."id" AND region."nom" = rattachements."region"
WHERE ville."paysId" = pays."id" AND ville."nom" = rattachements."ville";

ALTER TABLE "Region"
    ADD CONSTRAINT "Region_paysId_fkey"
    FOREIGN KEY ("paysId") REFERENCES "Pays"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Ville"
    ADD CONSTRAINT "Ville_regionId_fkey"
    FOREIGN KEY ("regionId") REFERENCES "Region"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Quartier" ALTER COLUMN "latitude" DROP NOT NULL;
ALTER TABLE "Quartier" ALTER COLUMN "longitude" DROP NOT NULL;

-- Older listing forms stored the selected city in Bien.region. Normalize known entries
-- while leaving unmatched legacy values available for manual correction.
WITH rattachements("ville", "region") AS (
    VALUES
        ('Dakar', 'Dakar'), ('Pikine', 'Dakar'), ('Guédiawaye', 'Dakar'),
        ('Rufisque', 'Dakar'), ('Keur Massar', 'Dakar'),
        ('Thiès', 'Thiès'), ('Mbour', 'Thiès'), ('Tivaouane', 'Thiès'),
        ('Joal-Fadiouth', 'Thiès'), ('Saly', 'Thiès'), ('Ngaparou', 'Thiès'), ('Somone', 'Thiès'),
        ('Diourbel', 'Diourbel'), ('Touba', 'Diourbel'), ('Mbacké', 'Diourbel'), ('Bambey', 'Diourbel'),
        ('Saint-Louis', 'Saint-Louis'), ('Richard-Toll', 'Saint-Louis'), ('Dagana', 'Saint-Louis'), ('Podor', 'Saint-Louis'),
        ('Louga', 'Louga'), ('Linguère', 'Louga'), ('Kébémer', 'Louga'),
        ('Matam', 'Matam'), ('Ourossogui', 'Matam'), ('Kanel', 'Matam'), ('Ranérou', 'Matam'),
        ('Fatick', 'Fatick'), ('Foundiougne', 'Fatick'), ('Gossas', 'Fatick'),
        ('Kaolack', 'Kaolack'), ('Nioro du Rip', 'Kaolack'), ('Guinguinéo', 'Kaolack'),
        ('Kaffrine', 'Kaffrine'), ('Koungheul', 'Kaffrine'), ('Birkelane', 'Kaffrine'),
        ('Tambacounda', 'Tambacounda'), ('Bakel', 'Tambacounda'), ('Goudiry', 'Tambacounda'), ('Koumpentoum', 'Tambacounda'),
        ('Kédougou', 'Kédougou'), ('Saraya', 'Kédougou'), ('Salémata', 'Kédougou'),
        ('Kolda', 'Kolda'), ('Vélingara', 'Kolda'), ('Médina Yoro Foulah', 'Kolda'),
        ('Sédhiou', 'Sédhiou'), ('Bounkiling', 'Sédhiou'), ('Goudomp', 'Sédhiou'),
        ('Ziguinchor', 'Ziguinchor'), ('Bignona', 'Ziguinchor'), ('Oussouye', 'Ziguinchor'), ('Cap Skirring', 'Ziguinchor')
), biensRattaches AS (
    SELECT ville."nom" AS ville, region."nom" AS region
    FROM rattachements
    JOIN "Pays" AS pays ON pays."code" = 'SN'
    JOIN "Ville" AS ville ON ville."paysId" = pays."id" AND ville."nom" = rattachements."ville"
    JOIN "Region" AS region ON region."paysId" = pays."id" AND region."nom" = rattachements."region"
)
UPDATE "Bien" AS bien
SET "ville" = COALESCE(bien."ville", biensRattaches.ville),
    "region" = biensRattaches.region
FROM biensRattaches
WHERE (bien."ville" = biensRattaches.ville OR bien."region" = biensRattaches.ville)
  AND (bien."region" IS DISTINCT FROM biensRattaches.region OR bien."ville" IS NULL);

UPDATE "Bien" AS bien
SET "ville" = ville."nom",
    "region" = region."nom"
FROM "Quartier" AS quartier
JOIN "Ville" AS ville ON ville."id" = quartier."villeId"
JOIN "Region" AS region ON region."id" = ville."regionId"
WHERE bien."quartierId" = quartier."id";

-- Older data represented several Dakar neighborhoods as cities. Keep those
-- records available for existing relations, but normalize their listing label
-- to the proper city so they do not appear as top-level communes.
WITH anciennesVillesDakar("ville") AS (
    VALUES
        ('Biscuiterie'), ('Cambérène'), ('Dakar Plateau'), ('Dieuppeul Derklé'),
        ('Fann Point E Amitie'), ('Gorée'), ('Grand Dakar'), ('Grand Yoff'),
        ('Gueule Tapee Fass Colobane'), ('Hann Bel-Air')
)
UPDATE "Bien" AS bien
SET "ville" = 'Dakar',
    "region" = 'Dakar'
FROM anciennesVillesDakar
WHERE bien."region" = anciennesVillesDakar."ville"
  AND (bien."ville" IS NULL OR bien."ville" = anciennesVillesDakar."ville");
