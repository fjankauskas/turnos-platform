#!/usr/bin/env bash
# Prepara la base de datos en Linux/Mac, desde la raíz del proyecto: bash scripts/setup-db.sh (repetible)
set -euo pipefail
docker compose up -d; sleep 5
mkdir -p prisma/migrations
if ! ls prisma/migrations | grep -q '_init$'; then npx prisma migrate dev --name init --schema prisma/schema.prisma; fi
ts=$(ls prisma/migrations | sort | tail -1 | sed 's/_.*//')
for e in $(ls prisma/extra_migrations | sort); do
  suffix=${e#*_}
  if ls prisma/migrations | grep -q "_${suffix}$"; then continue; fi
  ts=$((ts + 1)); mkdir -p "prisma/migrations/${ts}_${suffix}"; cp "prisma/extra_migrations/$e/migration.sql" "prisma/migrations/${ts}_${suffix}/migration.sql"; echo "Migración agregada: $suffix"
done
npm run db:migrate && npm run db:generate
docker compose exec db psql -U turnos -d turnos -c '\d "Appointment"' | grep appt_no_overlap
