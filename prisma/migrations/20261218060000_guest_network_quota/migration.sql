CREATE TABLE "guest_network_quotas" (
  "key" TEXT PRIMARY KEY,
  "count" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "guest_network_quotas_expiresAt_idx" ON "guest_network_quotas"("expiresAt");
