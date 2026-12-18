import { test } from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env, {
  NODE_ENV: 'test', DATABASE_URL: 'postgresql://localhost/test',
  JWT_SECRET: 'test-only-session-value', GOOGLE_CLIENT_ID: 'test',
  RAZORPAY_KEY_ID: 'test', RAZORPAY_KEY_SECRET: 'test', RAZORPAY_WEBHOOK_SECRET: 'test',
  R2_ACCOUNT_ID: 'test', R2_ACCESS_KEY_ID: 'test', R2_SECRET_ACCESS_KEY: 'test',
  R2_BUCKET_NAME: 'test', R2_PUBLIC_URL: 'https://example.invalid',
});
const wallpaperId = '12345678-1234-1234-1234-123456789abc';
const userId = 'test-user';
const clientRequestId = '22345678-1234-1234-1234-123456789abc';
const input = { wallpaperId, userId, guestId: null, clientRequestId };
const user = { isPremium: true, premiumUntil: new Date(Date.now() + 60000) };
const wallpaper = { id: wallpaperId, active: true, deletedAt: null, status: 'READY', isPremium: true, mediaType: 'IMAGE', originalPath: 'https://example.invalid/full.jpg' };
const existing = { id: wallpaperId, wallpaperId, userId, createdAt: new Date(), wallpaper };
globalThis.prisma = {
  download: { findUnique: async () => existing },
  wallpaper: { findUnique: async () => wallpaper },
  user: { findUnique: async () => user },
};
const { downloadService } = await import('../src/services/download.service.ts');
test('a committed download retry cannot bypass revocation, expiry, or ownership checks', async () => {
  const allowed = await downloadService.commit(input);
  assert.equal(allowed.idempotent, true);
  assert.equal(allowed.downloadId, existing.id);
  await assert.rejects(downloadService.commit({ ...input, userId: 'another-user' }), { statusCode: 409 });
  user.premiumUntil = new Date(0);
  await assert.rejects(downloadService.commit(input), { statusCode: 403 });
  user.premiumUntil = new Date(Date.now() + 60000);
  wallpaper.active = false;
  await assert.rejects(downloadService.commit(input), { statusCode: 404 });
  wallpaper.active = true;
  existing.createdAt = new Date(0);
  await assert.rejects(downloadService.commit(input), { statusCode: 409 });
});
