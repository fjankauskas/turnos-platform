# Prepara la base de datos en Windows (PowerShell), desde la raíz del proyecto:  .\scripts\setup-db.ps1
$ErrorActionPreference = 'Stop'
docker compose up -d
if ($LASTEXITCODE -ne 0) { throw 'Docker no está corriendo. Abrí Docker Desktop y reintentá.' }
Start-Sleep -Seconds 5

$mig = 'prisma\migrations'
New-Item -ItemType Directory -Force $mig | Out-Null
$init = Get-ChildItem $mig -Directory | Where-Object Name -like '*_init' | Select-Object -First 1
if (-not $init) {
  npx prisma migrate dev --name init --schema prisma/schema.prisma
  if ($LASTEXITCODE -ne 0) { throw 'Falló la migración init' }
  $init = Get-ChildItem $mig -Directory | Where-Object Name -like '*_init' | Select-Object -First 1
}
if (-not (Get-ChildItem $mig -Directory | Where-Object Name -like '*_anti_overlap')) {
  # el nombre se arma a partir del de init para que siempre ordene DESPUÉS (Prisma usa fechas en UTC)
  $ts = [decimal]($init.Name -replace '_init$', '') + 1
  $dir = "$mig\${ts}_anti_overlap"
  New-Item -ItemType Directory $dir | Out-Null
  $sql = Get-Content -Raw -Encoding UTF8 'prisma\extra_migrations\20261029000000_anti_overlap\migration.sql'
  [IO.File]::WriteAllText((Join-Path (Get-Location) "$dir\migration.sql"), $sql, (New-Object Text.UTF8Encoding $false))
}
npm run db:migrate
npm run db:generate
docker compose exec db psql -U turnos -d turnos -c "\d \"Appointment\"" | Select-String 'appt_no_overlap'
Write-Host 'Listo. Si arriba aparece appt_no_overlap, la base está completa.'
