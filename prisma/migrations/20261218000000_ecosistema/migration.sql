-- Ecosistema: otras apps que usan esta agenda por API. Sólo agrega tablas; no cambia datos existentes.
CREATE TABLE "EcoLinkCode" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EcoLinkCode_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "EcoLinkCode_codeHash_key" ON "EcoLinkCode"("codeHash");
CREATE INDEX "EcoLinkCode_organizationId_idx" ON "EcoLinkCode"("organizationId");
ALTER TABLE "EcoLinkCode" ADD CONSTRAINT "EcoLinkCode_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "EcoConnection" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "partner" TEXT NOT NULL,
    "partnerOrgId" TEXT NOT NULL,
    "partnerOrgName" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "signingSecret" TEXT NOT NULL,
    "callbackUrl" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdBy" TEXT NOT NULL,
    "lastSeenAt" TIMESTAMP(3),
    "touchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "pingedAt" TIMESTAMP(3),
    "pingAttempts" INTEGER NOT NULL DEFAULT 0,
    "nextPingAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EcoConnection_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "EcoConnection_keyHash_key" ON "EcoConnection"("keyHash");
CREATE INDEX "EcoConnection_organizationId_status_idx" ON "EcoConnection"("organizationId", "status");
ALTER TABLE "EcoConnection" ADD CONSTRAINT "EcoConnection_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "EcoBooking" (
    "connectionId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "appointmentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EcoBooking_pkey" PRIMARY KEY ("connectionId","idempotencyKey")
);
CREATE UNIQUE INDEX "EcoBooking_appointmentId_key" ON "EcoBooking"("appointmentId");
ALTER TABLE "EcoBooking" ADD CONSTRAINT "EcoBooking_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
