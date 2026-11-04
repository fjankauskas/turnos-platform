-- Garantiza a nivel de base de datos que un profesional no tenga dos turnos activos superpuestos.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "Appointment" ADD CONSTRAINT appt_no_overlap
  EXCLUDE USING gist ("professionalId" WITH =, tstzrange("startsAt", "endsAt", '[)') WITH &&)
  WHERE ("status" IN ('PENDING','CONFIRMED'));
ALTER TABLE "Appointment" ADD CONSTRAINT appt_range_valid CHECK ("endsAt" > "startsAt");

-- Evita que un profesional tenga dos turnos activos superpuestos.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "Appointment"
ADD CONSTRAINT appt_no_overlap
EXCLUDE USING gist (
  "professionalId" WITH =,
  tstzrange("startsAt", "endsAt", '[)') WITH &&
)
WHERE ("status" IN ('PENDING', 'CONFIRMED'));

ALTER TABLE "Appointment"
ADD CONSTRAINT appt_range_valid
CHECK ("endsAt" > "startsAt");