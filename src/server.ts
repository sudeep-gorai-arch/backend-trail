import app from './app';
import { env } from './config/env';
import prisma from './config/prisma';
import { googlePlayBillingService } from './services/googlePlayBilling.service';


const server = app.listen(
  env.PORT,
  '0.0.0.0',
  () => {

    console.log(
      `🚀 FlexiWalls API running on http://0.0.0.0:${env.PORT} [${env.NODE_ENV}]`
    );

  }
);

// Bounded, resumable periodic maintenance; no external calls unless explicitly enabled.
let cursor: string | undefined;
let busy = false;
const maintenance = setInterval(async () => {
  if (busy) return;
  busy = true;
  try {
    await prisma.guestNetworkQuota.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    if (process.env.ENABLE_PLAY_RECONCILIATION === 'true') {
      const batch = await prisma.subscription.findMany({
        where: { active: true, platform: 'GOOGLE', purchaseToken: { not: null } },
        orderBy: { id: 'asc' }, take: 20, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), select: { id: true, userId: true },
      });
      for (const sub of batch) await googlePlayBillingService.syncActivePurchase(sub.userId);
      cursor = batch.length === 20 ? batch[batch.length - 1].id : undefined;
    }
  } catch { console.warn('Periodic maintenance failed'); }
  finally { busy = false; }
}, 5 * 60_000);
maintenance.unref();

/** Close the HTTP server and DB pool cleanly on shutdown signals. */
const shutdown = (signal: string) => {
  console.log(`\n${signal} received. Shutting down gracefully...`);
  clearInterval(maintenance);
  server.close(() => {
    void prisma.$disconnect().then(() => process.exit(0));
  });
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
