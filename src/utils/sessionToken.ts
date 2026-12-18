import { createHash } from 'node:crypto';
export const sessionTokenHash = (token: string) => 'sha256:' + createHash('sha256').update(token).digest('hex');
