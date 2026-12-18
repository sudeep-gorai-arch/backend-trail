import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env';
import { ApiError } from './ApiError';

const hmac = (scope: string, input: string) =>
  createHmac('sha256', env.JWT_SECRET).update(scope + ':' + input).digest('base64url');
const equal = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export const issueMediaToken = (downloadId: string, now = Date.now()) => {
  const payload = Buffer.from(JSON.stringify({ downloadId, exp: now + 15 * 60_000 })).toString('base64url');
  return payload + '.' + hmac('download-media-v1', payload);
};
export const verifyMediaToken = (token: string, now = Date.now()): string => {
  if (token.length > 1024) throw ApiError.forbidden('Invalid media authorization.');
  const [payload, signature, ...rest] = token.split('.');
  if (!payload || !signature || rest.length || !equal(signature, hmac('download-media-v1', payload))) {
    throw ApiError.forbidden('Invalid media authorization.');
  }
  let data: { downloadId?: string; exp?: number };
  try { data = JSON.parse(Buffer.from(payload, 'base64url').toString()); }
  catch { throw ApiError.forbidden('Invalid media authorization.'); }
  if (!data.downloadId || !/^[a-f0-9-]{36}$/i.test(data.downloadId) ||
      !Number.isFinite(data.exp) || data.exp! <= now) throw ApiError.forbidden('Download authorization expired.');
  return data.downloadId;
};
export const guestCredential = (id: string) => hmac('guest-credential-v1', id);
export const validGuestCredential = (id: string, token?: string) =>
  !!token && equal(token, guestCredential(id));
export const networkQuotaKey = (ip: string, date = new Date()) =>
  hmac('guest-network-v1', date.toISOString().slice(0, 10) + ':' + ip.toLowerCase().replace(/^::ffff:/, ''));

export const mediaUrl = (downloadId: string) => {
  const origin = env.PUBLIC_API_ORIGIN || (env.NODE_ENV === 'production'
    ? 'https://flexiwalls.onrender.com' : 'http://localhost:' + env.PORT);
  return origin.replace(/\/$/, '') + '/api/media/' + issueMediaToken(downloadId);
};
