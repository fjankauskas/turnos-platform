'use client';
import { useEffect, useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { API, dayKey, hhmm } from '@/lib/api';
import { download, useList } from '@/lib/hooks';
import { fmtDay } from '@/lib/time';
import { Btn, Card, Col, DataTable, inputCls, Modal, SectionTitle, Split, Stepper, STATUS_LABEL } from '@/lib/ui';
import { S } from './types';

export function Clientes({ call, org, go, params, toast, tick }: S) {
  const { data, load } = useList<any>(call, '/customers'); const [q, setQ] = useState(''); const [selId, setSelId] = useState<string | null>(params?.customerId ?? null);
  const [hist, setHist] = useState<any[]>([]); const [del, setDel] = useState(false);
  useEffect(() => { if (tick) load(); }, [tick]);
  const rows = useMemo(() => data.filter((c) => !q || (c.name + c.phone + (c.email ?? '')).toLowerCase().includes(q.toLowerCase())), [data, q]);
  const sel = data.find((c) => c.id === selId);
  useEffect(() => { if (!sel) return setHist([]); call<any[]>(`/appointments?q=${encodeURIComponent(sel.phone)}&from=${new Date(Date.now() - 730 * 864e5).toISOString()}&to=${new Date(Date.now() + 365 * 864e5).toISOString()}`).then((l) => setHist(l.filter((a) => a.customerId === sel.id).reverse())).catch(() => {}); }, [selId, data]);
  const exportCsv = async () => { const t = sessionStorage.getItem('t'); const r = await fetch(`${API}/orgs/${org.id}/export/appointments.csv?from=${new Date(Date.now() - 365 * 864e5).toISOString()}&to=${new Date(Date.now() + 365 * 864e5).toISOString()}`, { headers: { Authorization: `Bearer ${t}` } }); download(await r.blob(), 'turnos.csv'); };
  const cols: Col<any>[] = [
    { key: 'n', label: 'Cliente', render: (c) => <span className="text-gray-900 dark:text-white">{c.name}</span> }, { key: 'p', label: 'Teléfono', render: (c) => c.phone },
    { key: 'e', label: 'Correo', render: (c) => c.email ?? '—' }, { key: 'a', label: 'Ausencias', align: 'right', render: (c) => c.noShows },
    { key: 'w', label: 'Avisos', render: (c) => <span className="text-xs">{c.consentEmail ? 'Correo' : ''}{c.consentWhatsapp ? ' · WhatsApp' : ''}</span> }];
  const right = sel ? (<>
    <Card className="space-y-2"><div className="text-lg font-semibold text-gray-900 dark:text-white">{sel.name}</div><div className="text-sm text-gray-600 dark:text-gray-300">{sel.phone}{sel.email ? ` · ${sel.email}` : ''}</div>
      <div className="text-sm text-gray-600 dark:text-gray-300">Ausencias registradas: <b>{sel.noShows}</b></div><div className="text-xs text-gray-500">Cliente desde {new Date(sel.createdAt).toLocaleDateString('es-AR')}</div>
      <div className="flex flex-wrap gap-2 pt-1"><Btn ghost size="sm" onClick={() => go('agenda')}>Ir a la agenda</Btn><Btn tone="red" size="sm" onClick={() => setDel(true)}>Eliminar datos</Btn></div></Card>
    <Card><div className="mb-3 text-sm font-medium text-gray-900 dark:text-white">Historial de turnos</div>
      {hist.length ? <Stepper steps={hist.slice(0, 10).map((a, i) => ({ title: `${a.serviceName} · ${STATUS_LABEL[a.status]}`, sub: `${fmtDay(dayKey(a.startsAt, org.timezone), { day: 'numeric', month: 'short', year: 'numeric' })} ${hhmm(a.startsAt, org.timezone)} hs`, state: i === 0 ? 'current' : 'done' }))} /> : <p className="text-sm text-gray-500">Sin turnos registrados.</p>}</Card></>) : (
    <Card className="space-y-3"><div className="text-sm font-medium text-gray-900 dark:text-white">Opciones</div><p className="text-sm text-gray-500">Seleccioná un cliente para ver su historial.</p>
      <Btn ghost className="w-full" onClick={exportCsv}><Download size={15} />Exportar turnos (CSV)</Btn></Card>);
  return (<Split right={right}><SectionTitle sub={`${rows.length} clientes`}>Clientes</SectionTitle>
    <div className="flex gap-2"><div className="relative flex-1"><Search size={16} className="absolute left-3 top-3 text-gray-400" /><input className={inputCls + ' !pl-9'} placeholder="Buscar por nombre, teléfono o correo…" value={q} onChange={(e) => setQ(e.target.value)} /></div>{sel && <Btn ghost onClick={exportCsv}><Download size={15} />CSV</Btn>}</div>
    <DataTable cols={cols} rows={rows} selected={selId} onSelect={(c) => setSelId(c.id)} empty="Todavía no hay clientes." />
    {del && sel && <Modal title="Eliminar datos personales" onClose={() => setDel(false)} footer={<><Btn tone="red" onClick={async () => { try { await call(`/customers/${sel.id}`, { method: 'DELETE' }); toast('Datos anonimizados'); setDel(false); setSelId(null); load(); } catch (e: any) { toast(e.message, false); } }}>Eliminar</Btn><Btn ghost onClick={() => setDel(false)}>Cancelar</Btn></>}>
      <p className="text-sm text-gray-700 dark:text-gray-300">Se borran el nombre, teléfono, correo y notas de <b>{sel.name}</b>. Los turnos quedan como registro anónimo para las estadísticas. No se puede deshacer.</p></Modal>}
  </Split>);
}
