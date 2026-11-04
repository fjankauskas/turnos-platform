import { resolve } from 'path';
export const uploadDir = () => process.env.UPLOAD_DIR ?? resolve(process.cwd(), 'uploads');
/** Solo acepta imágenes subidas por nosotros (/media/...) o enlaces http(s). Rechaza javascript:, data:, etc. */
export function cleanUrl(u?: string | null, max = 500): string | null {
  const t = (u ?? '').trim(); if (!t) return null;
  if (/^\/media\/[A-Za-z0-9-]+\/[A-Za-z0-9-]+\.(jpg|png|webp)$/.test(t)) return t;
  const full = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : 'https://' + t;   // "kick.com" -> "https://kick.com"
  try { const x = new URL(full); return ['http:', 'https:'].includes(x.protocol) && x.hostname.includes('.') && full.length <= max ? full : null; } catch { return null; }
}
export const REEL_RE = /^https:\/\/(www\.)?instagram\.com\/(reel|p|tv)\/[A-Za-z0-9_-]+\/?(\?.*)?$/;
