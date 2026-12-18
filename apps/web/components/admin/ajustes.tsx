'use client';
import { useEffect, useState } from 'react';
import { Copy } from 'lucide-react';
import { API } from '@/lib/api';
import { Btn, Card, Field, inputCls, SectionTitle } from '@/lib/ui';
import { S } from './types';
import { PerfilPublico } from './perfil';
import { Avisos } from './avisos';
import { Ecosistema } from './ecosistema';

export function Ajustes(props: S) {
  const { call, org, toast, reloadOrg } = props;
  const [f, setF] = useState({ description: org.description ?? '', confirmMode: org.confirmMode, holdMinutes: org.holdMinutes, minNoticeMinutes: org.minNoticeMinutes });
  const [i, setI] = useState<any>(); const [tok, setTok] = useState('');
  const refresh = () => call<any>('/integrations').then(setI).catch(() => {}); useEffect(() => { refresh(); }, []);
  const st = (k: string) => i?.integrations.find((x: any) => x.kind === k)?.status === 'ACTIVE' ? 'Conectado' : 'Sin conectar';
  const run = async (fn: () => Promise<any>, ok?: string) => { try { await fn(); if (ok) toast(ok); } catch (e: any) { toast(e.message, false); } };
  const go = (path: string, init?: RequestInit) => run(async () => { const r: any = await call(path, init); if (r.url) location.href = r.url; });
  const url = `${typeof location !== 'undefined' ? location.origin : ''}/n/${org.slug}`; const owner = org.role === 'OWNER';
  return (<div className="mx-auto w-full max-w-3xl space-y-4"><SectionTitle sub="Reservas, avisos, cobros y plan">Ajustes</SectionTitle>
    <Card className="space-y-3"><h3 className="font-semibold text-gray-900 dark:text-white">Tu página de reservas</h3>
      <div className="flex gap-2"><input readOnly className={inputCls} value={url} /><Btn ghost onClick={() => { navigator.clipboard?.writeText(url); toast('Enlace copiado'); }}><Copy size={15} />Copiar</Btn></div></Card>
    <PerfilPublico {...props} />
    <Avisos {...props} />
    <Ecosistema {...props} />
    <Card className="space-y-4"><h3 className="font-semibold text-gray-900 dark:text-white">Reservas</h3>
      <Field label="Descripción del negocio"><input className={inputCls} maxLength={200} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      <Field label="Confirmación de turnos"><select className={inputCls} value={f.confirmMode} onChange={(e) => setF({ ...f, confirmMode: e.target.value })}><option value="MANUAL">El negocio aprueba cada solicitud</option><option value="AUTO">Automática al reservar</option></select></Field>
      <div className="grid gap-4 sm:grid-cols-2"><Field label="Vencimiento de solicitudes (min)"><input type="number" className={inputCls} value={f.holdMinutes} onChange={(e) => setF({ ...f, holdMinutes: +e.target.value })} /></Field><Field label="Aviso mínimo para reservar (min)"><input type="number" className={inputCls} value={f.minNoticeMinutes} onChange={(e) => setF({ ...f, minNoticeMinutes: +e.target.value })} /></Field></div>
      <Btn onClick={() => run(async () => { await call('/settings', { method: 'PATCH', body: JSON.stringify(f) }); reloadOrg(); }, 'Ajustes guardados')}>Guardar ajustes</Btn></Card>
    <Card className="space-y-3"><h3 className="font-semibold text-gray-900 dark:text-white">Plan: {org.plan}</h3>{org.limits && <ul className="text-sm text-gray-600 dark:text-gray-300"><li>Servicios: <b>{org.usage.services}</b> de {org.limits.services}</li><li>Profesionales: <b>{org.usage.pros}</b> de {org.limits.pros}</li><li>Turnos de este mes: <b>{org.usage.appts}</b> de {org.limits.appts}</li></ul>}
      {i?.subscription && <p className="text-sm text-gray-500">Suscripción: {i.subscription.status}</p>}
      {owner ? <div className="flex flex-wrap gap-2"><Btn tone="purple" onClick={() => go('/subscription/checkout', { method: 'POST', body: JSON.stringify({ plan: 'PRO' }) })}>Pasar a PRO</Btn><Btn tone="pink" onClick={() => go('/subscription/checkout', { method: 'POST', body: JSON.stringify({ plan: 'PREMIUM' }) })}>Pasar a PREMIUM</Btn></div> : <p className="text-sm text-gray-500">Solo el propietario puede cambiar el plan.</p>}</Card>
    <Card className="space-y-3"><h3 className="font-semibold text-gray-900 dark:text-white">Mercado Pago (señas) · {st('MERCADOPAGO')}</h3>
      <div className="flex gap-2"><input className={inputCls} placeholder="Access Token de tu cuenta" value={tok} onChange={(e) => setTok(e.target.value)} /><Btn disabled={!tok || !owner} onClick={() => run(async () => { await call('/integrations/mercadopago', { method: 'PUT', body: JSON.stringify({ accessToken: tok }) }); setTok(''); refresh(); }, 'Mercado Pago conectado')}>Conectar</Btn></div>
      <p className="text-xs text-gray-500">Configurá en tu cuenta de Mercado Pago el webhook: {API}/payments/mp/webhook/{org.id}</p></Card>
    <Card className="flex items-center justify-between gap-3"><div><h3 className="font-semibold text-gray-900 dark:text-white">Google Calendar · {st('GOOGLE_CALENDAR')}</h3><p className="text-xs text-gray-500">Envía los turnos confirmados a tu calendario.</p></div><Btn tone="teal" disabled={!owner} onClick={() => go('/integrations/google/connect')}>Conectar</Btn></Card>
  </div>);
}
