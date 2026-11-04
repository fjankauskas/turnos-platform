-- Perfil público del negocio: logo, fotos, reels, contacto y reseñas; foto de cada profesional.
-- Idempotente (IF NOT EXISTS): no falla si la columna ya fue creada por la migración inicial.
ALTER TABLE "Organization"
  ADD COLUMN IF NOT EXISTS "logoUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "coverUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "reelUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "contactPhone" TEXT,
  ADD COLUMN IF NOT EXISTS "address" TEXT,
  ADD COLUMN IF NOT EXISTS "instagramUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "websiteUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "googleMapsUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "googlePlaceId" TEXT,
  ADD COLUMN IF NOT EXISTS "reviews" JSONB;

ALTER TABLE "Professional" ADD COLUMN IF NOT EXISTS "photoUrl" TEXT;
