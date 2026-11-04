'use client';
import { useEffect, useRef } from 'react';
/** Widget Cloudflare Turnstile; no renderiza nada si no hay NEXT_PUBLIC_TURNSTILE_SITEKEY. */
export function Captcha({ onToken }: { onToken: (t: string) => void }) {
  const ref = useRef<HTMLDivElement>(null); const key = process.env.NEXT_PUBLIC_TURNSTILE_SITEKEY;
  useEffect(() => {
    if (!key) return;
    const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true;
    s.onload = () => (window as any).turnstile.render(ref.current, { sitekey: key, callback: onToken }); document.head.appendChild(s);
  }, [key]);
  return key ? <div ref={ref} /> : null;
}
