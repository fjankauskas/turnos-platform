import { ForbiddenException } from '@nestjs/common';
/** Cloudflare Turnstile. Si TURNSTILE_SECRET no está definido, la verificación se omite (solo desarrollo). */
export async function verifyCaptcha(token?: string) {
  const secret = process.env.TURNSTILE_SECRET; if (!secret) return;
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: new URLSearchParams({ secret, response: token ?? '' }) });
  if (!(await r.json() as any).success) throw new ForbiddenException('No pudimos verificar que sos una persona');
}
