import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
Object.assign(process.env, {
  NODE_ENV: 'test', DATABASE_URL: 'postgresql://localhost/test',
  JWT_SECRET: 'test-only-session-value', GOOGLE_CLIENT_ID: 'test',
  RAZORPAY_KEY_ID: 'test', RAZORPAY_KEY_SECRET: 'test', RAZORPAY_WEBHOOK_SECRET: 'test',
  R2_ACCOUNT_ID: 'test', R2_ACCESS_KEY_ID: 'test', R2_SECRET_ACCESS_KEY: 'test',
  R2_BUCKET_NAME: 'test', R2_PUBLIC_URL: 'https://example.invalid',
});
const { issueMediaToken, verifyMediaToken, guestCredential, validGuestCredential, networkQuotaKey } = await import('../src/utils/mediaAuthorization.ts');
const { toWallpaperDTO } = await import('../src/utils/dto.ts');
const { issueUploadGrant, verifyUploadGrant } = await import('../src/utils/uploadGrant.ts');
const { sessionTokenHash } = await import('../src/utils/sessionToken.ts');
const { verifyWebhookSignature } = await import('../src/routes/razorpayWebhook.ts');
const id = '12345678-1234-1234-1234-123456789abc';
test('media authorization expires and rejects signature changes', () => {
  const token = issueMediaToken(id, 100);
  assert.equal(verifyMediaToken(token, 100), id);
  assert.throws(() => verifyMediaToken(token, 901000), /expired/);
  assert.throws(() => verifyMediaToken(token + 'a', 100), /Invalid/);
});
test('missing locked preview never falls back to original even through an alias', () => {
  const original = 'https://example.invalid/full.jpg';
  const row = { id, isPremium: true, mediaType: 'IMAGE', originalPath: original, thumbnailPath: original, imageUrl: original };
  const dto = toWallpaperDTO({}, row);
  assert.equal(dto.imageUrl, null);
  assert.equal(dto.thumbnailUrl, null);
  assert.equal(dto.downloadUrl, null);
  assert.ok(!JSON.stringify(dto).includes(original));
});
test('catalog shows genuine public preview but no full video bytes', () => {
  const original = 'https://example.invalid/full.mp4';
  const dto = toWallpaperDTO({}, { id, mediaType: 'VIDEO', videoPath: original, videoPreviewPath: original, thumbnailPath: 'https://example.invalid/poster.webp' }, { canAccessPremium: true });
  assert.equal(dto.videoUrl, null);
  assert.equal(dto.downloadUrl, null);
  assert.equal(dto.thumbnailUrl, 'https://example.invalid/poster.webp');
  assert.ok(!JSON.stringify(dto).includes(original));
});
test('signed guest credential binds identity; network daily key rotates', () => {
  const token = guestCredential(id);
  assert.ok(validGuestCredential(id, token));
  assert.equal(validGuestCredential(id + 'x', token), false);
  assert.notEqual(networkQuotaKey('192.0.2.1', new Date('2026-01-01')), networkQuotaKey('192.0.2.1', new Date('2026-01-02')));
});
test('upload grant cannot be reused on another method or path', () => {
  const hash = sessionTokenHash('test');
  const token = issueUploadGrant(hash, 'POST', '/api/wallpapers');
  assert.equal(verifyUploadGrant(token, 'POST', '/api/wallpapers'), hash);
  assert.throws(() => verifyUploadGrant(token, 'DELETE', '/api/wallpapers'));
  assert.throws(() => verifyUploadGrant(token, 'POST', '/api/categories'));
});
test('Razorpay webhook HMAC validates exact raw bytes and rejects tampering', () => {
  const body = Buffer.from('{"event":"payment.captured"}');
  const signature = createHmac('sha256', 'test').update(body).digest('hex');
  assert.ok(verifyWebhookSignature(body, signature, 'test'));
  assert.equal(verifyWebhookSignature(Buffer.concat([body, Buffer.from(' ')]), signature, 'test'), false);
});
