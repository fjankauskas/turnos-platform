# Plataforma de turnos (SaaS multiempresa)

Monorepo: `apps/api` (NestJS + Prisma + BullMQ), `apps/web` (Next.js), `prisma/` (esquema y migración), `docs/`.

## Arranque rápido
1. `cp .env.example .env` y completar secretos.
2. `docker compose up -d` (PostgreSQL 16 y Redis).
3. `npm install`
4. Base de datos: `.\scripts\setup-db.ps1` (Windows) o `bash scripts/setup-db.sh`; detalle en `docs/setup.md`.
5. `npm run dev:api` y `npm run dev:web`.

## Qué incluye
Reservas públicas, panel completo (agenda día/semana/mes, servicios, equipo, horarios, bloqueos, clientes, configuración, integraciones, avisos fallidos, estadísticas), planes con límites, señas y suscripciones con Mercado Pago, Google (login y Calendar), WhatsApp/correo, lista de espera, reprogramación por el cliente, recuperación de contraseña, verificación de correo, exportación/anonimización, administración de plataforma (`/platform`) y PWA.

## Pantallas
`/admin` (acceso + panel con 6 secciones: Agenda, Clientes, Servicios y equipo, Horarios, Ajustes, Resumen), `/n/<enlace>` (reserva en una sola pantalla a ancho completo, con equipo, fotos, reseñas, reels y contacto), `/t/<token>` (gestión del turno) y `/platform` (administrador). Estilo: Tailwind; después de actualizar corré `npm install` para instalar `tailwindcss` y `lucide-react`.

## Estado real de este entregable
Ver `docs/limitations.md`. **El código no fue compilado ni ejecutado** al generarlo (sin red para instalar dependencias): hay que correr `npm install`, `npm test` y las pruebas de `docs/test-plan.md` antes de usarlo.

## Ecosistema
Otras apps pueden usar esta agenda por API: ver `docs/ecosistema.md`.
