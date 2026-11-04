# Arquitectura
Monolito modular. **Multiempresa:** toda tabla de negocio lleva `organizationId`; `OrgGuard` valida JWT + membresía por cada request a `/orgs/:orgId/*`; la API pública solo expone catálogo y horarios libres.
**Reservas:** (1) se recalcula disponibilidad en el servidor; (2) transacción que crea cliente, turno, evento y filas outbox; (3) la restricción `EXCLUDE USING gist` de PostgreSQL rechaza solapamientos concurrentes (error 23P01 → 409).
**Notificaciones:** patrón outbox. `NotificationJob` se escribe en la misma transacción; `Scheduler.relay` toma filas con reclamo atómico y las encola en BullMQ; el worker envía, registra resultado y reintenta con backoff exponencial (máx. 5) antes de marcar `FAILED`; `idempotencyKey` único evita duplicados. Un fallo de envío nunca altera el turno.
**Tiempo:** instantes en UTC; zona por negocio (`America/Argentina/Buenos_Aires` por defecto); luxon calcula los horarios locales.
**Estados:** PENDING → CONFIRMED | REJECTED | CANCELLED_*; CONFIRMED → COMPLETED | NO_SHOW | CANCELLED_*. Las pendientes vencen (`holdMinutes`).
**Gestión sin cuenta:** token HMAC por turno, hash almacenado, válido hasta 7 días después del turno; cancelación online hasta 2 h antes.
