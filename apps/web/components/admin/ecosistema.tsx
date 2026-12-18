'use client';
import { useEffect, useState } from 'react';
import { Copy, ExternalLink } from 'lucide-react';
import { Btn, Card, inputCls } from '@/lib/ui';
import { S } from './types';

type App = { key: string; name: string; headline: string; body: string; cta: string; url: string };
type Panel = { available: boolean; connections: { id: string; partner: string; partnerOrgName: string; createdAt: string; lastSeenAt: string | null; problem: string | null }[]; apps: App[] };

/** Conexión con la App Hospital y presentación de las otras apps. La agenda sigue viviendo acá. */
export function Ecosistema({ call, org, toast }: S) {
  const [p, setP] = useState<Panel>(), [code, setCode] = useState<{ code: string; expiresAt: string } | null>(null), [busy, setBusy] = useState(false), can = org.role === 'OWNER' || org.role === 'ADMIN';
  const load = () => call<Panel>('/ecosystem').then(setP).catch(() => {}); useEffect(() => { load(); }, []);
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e: any) { toast(e.message, false); } finally { setBusy(false); } };
  if (!p || (!p.available && !p.connections.length)) return null;
  return (<><Card className="space-y-3"><h3 className="font-semibold text-gray-900 dark:text-white">App Hospital</h3>
    <p className="text-sm text-gray-600 dark:text-gray-300">Tus pacientes pueden sacar turno desde la App Hospital y el turno aparece en esta agenda. Los horarios, bloqueos y servicios se siguen manejando acá.</p>
    {p.connections.map((c) => <div key={c.id} className="rounded-lg border border-gray-200 p-3 dark:border-gray-700"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-medium text-gray-900 dark:text-white">Conectado con {c.partnerOrgName}</p><p className="text-xs text-gray-500 dark:text-gray-400">{c.lastSeenAt ? `Último uso: ${new Date(c.lastSeenAt).toLocaleString('es-AR')}` : 'Todavía no se usó'}</p></div>
      {can && <Btn ghost size="sm" disabled={busy} onClick={() => { if (confirm('¿Desconectar? Los turnos ya tomados quedan en tu agenda, pero dejan de actualizarse en la App Hospital.')) run(async () => { await call(`/ecosystem/${c.id}`, { method: 'DELETE' }); toast('Desconectado'); await load(); }); }}>Desconectar</Btn>}</div>
      {c.problem && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{c.problem}. Reintentamos solos.</p>}</div>)}
    {can && p.available && (code ? <div className="space-y-2"><label className="block text-sm font-medium text-gray-900 dark:text-white">Código para conectar<div className="mt-1.5 flex gap-2"><input readOnly className={`${inputCls} font-mono`} value={code.code} /><Btn ghost onClick={() => { navigator.clipboard?.writeText(code.code); toast('Código copiado'); }}><Copy size={15} />Copiar</Btn></div></label><p className="text-xs text-gray-500 dark:text-gray-400">Pegalo en la App Hospital, en Ecosistema. Sirve una sola vez y vence a las {new Date(code.expiresAt).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })}.</p></div>
      : <Btn disabled={busy} onClick={() => run(async () => { setCode(await call('/ecosystem/code', { method: 'POST' })); })}>{p.connections.length ? 'Conectar de nuevo' : 'Conectar con la App Hospital'}</Btn>)}
    {!can && <p className="text-xs text-gray-500">Sólo el propietario o un administrador puede conectar.</p>}</Card>
    {p.apps.length > 0 && <Card className="space-y-3"><h3 className="font-semibold text-gray-900 dark:text-white">Otras apps que trabajan con Turnos</h3>
      <ul className="divide-y divide-gray-200 dark:divide-gray-700">{p.apps.map((a) => <li key={a.key} className="py-3 first:pt-0 last:pb-0"><p className="text-sm font-semibold text-gray-900 dark:text-white">{a.name}: {a.headline}</p><p className="mt-0.5 text-sm text-gray-600 dark:text-gray-300">{a.body}</p><a className="mt-1.5 inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:underline dark:text-blue-400" href={a.url} target="_blank" rel="noopener noreferrer">{a.cta}<ExternalLink size={14} /></a></li>)}</ul></Card>}</>);
}
