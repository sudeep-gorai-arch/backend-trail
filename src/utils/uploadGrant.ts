import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { ApiError } from './ApiError';

const permitted = (method: string, path: string) =>
  (method === 'POST' && ['/api/wallpapers', '/api/wallpapers/batch', '/api/categories'].includes(path)) ||
  (['PUT', 'PATCH'].includes(method) && /^\/api\/categories\/[a-zA-Z0-9_-]+$/.test(path));
export const issueUploadGrant = (sessionHash: string, method: string, path: string) => {
  if (!permitted(method, path)) throw ApiError.forbidden('Upload path not permitted.');
  return jwt.sign({ sessionHash, method, path }, env.JWT_SECRET, { algorithm: 'HS256', audience: 'flexiwalls-upload', expiresIn: '2m' });
};
export const verifyUploadGrant = (token: string, method: string, path: string) => {
  const claims = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'], audience: 'flexiwalls-upload' }) as { sessionHash?: string; method?: string; path?: string };
  if (!permitted(method, path) || method !== claims.method || path !== claims.path || !/^sha256:[a-f0-9]{64}$/.test(claims.sessionHash || '')) throw ApiError.forbidden('Invalid upload grant.');
  return claims.sessionHash!;
};
