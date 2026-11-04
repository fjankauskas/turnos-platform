import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';
const key = () => { const k = Buffer.from(process.env.ENCRYPTION_KEY ?? '', 'base64'); if (k.length !== 32) throw new Error('ENCRYPTION_KEY debe ser 32 bytes en base64'); return k; };
/** AES-256-GCM para tokens de terceros guardados en Integration.config. */
export function encrypt(plain: string) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
}
export function decrypt(b64: string) {
  const b = Buffer.from(b64, 'base64'), d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}
