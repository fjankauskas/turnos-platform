# Prepara la base de datos en Windows (PowerShell), desde la raíz del proyecto:  .\scripts\setup-db.ps1
# Es repetible: solo crea las migraciones que todavía no están.
$ErrorActionPreference = 'Stop'
docker compose up -d
if ($LASTEXITCODE -ne 0) { throw 'Docker no está corriendo. Abrí Docker Desktop y reintentá.' }
Start-Sleep -Seconds 5

$mig = 'prisma\migrations'
New-Item -ItemType Directory -Force $mig | Out-Null
if (-not (Get-ChildItem $mig -Directory | Where-Object Name -like '*_init')) {
  npx prisma migrate dev --name init --schema prisma/schema.prisma
  if ($LASTEXITCODE -ne 0) { throw 'Falló la migración init' }
}
# Cada migración extra se copia con un nombre que ordena DESPUÉS de las existentes (Prisma usa fechas en UTC).
$ts = [decimal](((Get-ChildItem $mig -Directory | Sort-Object Name | Select-Object -Last 1).Name) -replace '_.*$', '')
foreach ($e in (Get-ChildItem 'prisma\extra_migrations' -Directory | Sort-Object Name)) {
  $suffix = $e.Name -replace '^\d+_', ''
  if (Get-ChildItem $mig -Directory | Where-Object Name -like "*_$suffix") { continue }
  $ts += 1; $dir = "$mig\${ts}_$suffix"; New-Item -ItemType Directory $dir | Out-Null
  $sql = Get-Content -Raw -Encoding UTF8 "$($e.FullName)\migration.sql"
  [IO.File]::WriteAllText((Join-Path (Get-Location) "$dir\migration.sql"), $sql, (New-Object Text.UTF8Encoding $false))
  Write-Host "Migración agregada: $suffix"
}
npm run db:migrate
npm run db:generate
docker compose exec db psql -U turnos -d turnos -c "\d \"Appointment\"" | Select-String 'appt_no_overlap'
Write-Host 'Listo. Si arriba aparece appt_no_overlap, la base está completa.'
