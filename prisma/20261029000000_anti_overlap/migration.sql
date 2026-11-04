-- Garantiza a nivel de base de datos que un profesional no tenga dos turnos activos superpuestos.
-- Prisma guarda DateTime como "timestamp" sin zona (UTC), por eso se usa tsrange.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "Appointment" ADD CONSTRAINT appt_no_overlap
  EXCLUDE USING gist ("professionalId" WITH =, tsrange("startsAt", "endsAt", '[)') WITH &&)
  WHERE ("status" IN ('PENDING', 'CONFIRMED'));

ALTER TABLE "Appointment" ADD CONSTRAINT appt_range_valid CHECK ("endsAt" > "startsAt");
