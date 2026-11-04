'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Btn, Card, Field, inputCls, ThemeToggle } from '@/lib/ui';

type Modo = 'login' | 'registro' | 'recuperar' | 'reset' | 'verificar';
export function AuthScreen({ onAuth }: { onAuth: (token: string, orgId: string | null) => void }) {
  const [modo, setModo] = useState<Modo>('login'); const [msg, setMsg] = useState<{ t: string; ok: boolean } | null>(null); const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ email: '', password: '', businessName: '', slug: '' }); const [tk, setTk] = useState('');
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  useEffect(() => {
    const q = new URLSearchParams(location.search); const m = q.get('modo') as Modo | null, t = q.get('token') ?? ''; setTk(t);
    if (m) setModo(m);
    if (m === 'verificar') api('/auth/verify', { method: 'POST', body: JSON.stringify({ token: t }) }).then(() => setMsg({ t: 'Correo verificado. Ya podés ingresar.', ok: true })).catch((e) => setMsg({ t: e.message, ok: false }));
    const code = q.get('code');
    if (code) api<any>('/auth/google', { method: 'POST', body: JSON.stringify({ code, redirectUri: location.origin + '/admin' }) }).then((r) => onAuth(r.token, r.organizations[0]?.organizationId ?? null)).catch((e) => setMsg({ t: e.message, ok: false }));
  }, []);
  async function submit() {
    setBusy(true); setMsg(null);
    try {
      if (modo === 'login') { const r = await api<any>('/auth/login', { method: 'POST', body: JSON.stringify({ email: f.email, password: f.password }) }); onAuth(r.token, r.organizations[0]?.organizationId ?? null); }
      if (modo === 'registro') { const r = await api<any>('/auth/register', { method: 'POST', body: JSON.stringify(f) }); onAuth(r.token, r.organizationId); }
      if (modo === 'recuperar') { await api('/auth/forgot', { method: 'POST', body: JSON.stringify({ email: f.email }) }); setMsg({ t: 'Si el correo existe, te enviamos un enlace.', ok: true }); }
      if (modo === 'reset') { await api('/auth/reset', { method: 'POST', body: JSON.stringify({ token: tk, password: f.password }) }); setMsg({ t: 'Contraseña actualizada. Ya podés ingresar.', ok: true }); setModo('login'); }
    } catch (e: any) { setMsg({ t: e.message, ok: false }); } finally { setBusy(false); }
  }
  const google = () => { location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? '', redirect_uri: location.origin + '/admin', response_type: 'code', scope: 'openid email' }); };
  const titles: Record<Modo, string> = { login: 'Ingresar al panel', registro: 'Crear mi negocio', recuperar: 'Recuperar contraseña', reset: 'Nueva contraseña', verificar: 'Verificación de correo' };
  return (<div className="flex min-h-screen items-center justify-center bg-gray-50 p-4 dark:bg-gray-900"><div className="w-full max-w-md">
    <div className="mb-3 flex justify-end"><ThemeToggle /></div>
    <Card className="space-y-4 p-6"><h1 className="text-2xl font-light tracking-tight text-gray-900 dark:text-white">{titles[modo]}</h1>
      {modo === 'registro' && <><Field label="Nombre del negocio"><input className={inputCls} value={f.businessName} onChange={set('businessName')} /></Field>
        <Field label="Enlace de tu página"><input className={inputCls} placeholder="peluqueria-sol" value={f.slug} onChange={set('slug')} /></Field>
        <p className="-mt-2 text-xs text-gray-500 dark:text-gray-400">Tus clientes reservan en /n/{f.slug || 'tu-enlace'}</p></>}
      {['login', 'registro', 'recuperar'].includes(modo) && <Field label="Correo"><input type="email" className={inputCls} value={f.email} onChange={set('email')} /></Field>}
      {['login', 'registro', 'reset'].includes(modo) && <Field label={modo === 'login' ? 'Contraseña' : 'Contraseña (mínimo 10 caracteres)'}><input type="password" className={inputCls} value={f.password} onChange={set('password')} onKeyDown={(e) => e.key === 'Enter' && modo === 'login' && submit()} /></Field>}
      {modo !== 'verificar' && <Btn className="w-full" disabled={busy} onClick={submit}>{{ login: 'Ingresar', registro: 'Crear cuenta', recuperar: 'Enviar enlace', reset: 'Guardar contraseña' }[modo]}</Btn>}
      {modo === 'login' && <Btn ghost className="w-full" onClick={google}>Ingresar con Google</Btn>}
      {msg && <p role="alert" className={msg.ok ? 'text-sm text-green-600 dark:text-green-400' : 'text-sm text-red-600 dark:text-red-400'}>{msg.t}</p>}
      <div className="flex flex-wrap justify-between gap-2 text-sm text-blue-600 dark:text-blue-400">
        {modo !== 'login' && <button onClick={() => { setModo('login'); setMsg(null); }}>Ya tengo cuenta</button>}
        {modo === 'login' && <><button onClick={() => setModo('recuperar')}>Olvidé mi contraseña</button><button onClick={() => setModo('registro')}>Crear mi negocio</button></>}</div></Card></div></div>);
}
