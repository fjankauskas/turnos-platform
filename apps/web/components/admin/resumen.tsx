'use client';
import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { API } from '@/lib/api';
import { download, useList } from '@/lib/hooks';
import { Btn, Card, Col, DataTable, SectionTitle, Split, StatusBadge } from '@/lib/ui';
import { S } from './types';

export function Resumen({ call, org, go, toast, tick }: S) {
  const [s, setS] = useState<any>(); const { data: failed, load } = useList<any>(call, '/notifications/failed');
  useEffect(() => { call<any>('/stats').then(setS).catch(() => {}); if (tick) load(); }, [call, tick]);
  const retry = async (id: string) => { try { await call(`/notifications/${id}/retry`, { method: 'POST' }); load(); toast('Se reintentará el envío'); } catch (e: any) { toast(e.message, false); } };
  const exportCsv = async () => { const t = sessionStorage.getItem('t'); const r = await fetch(`${API}/orgs/${org.id}/export/appointments.csv?from=${new Date(Date.now() - 365 * 864e5).toISOString()}&to=${new Date(Date.now() + 365 * 864e5).toISOString()}`, { headers: { Authorization: `Bearer ${t}` } }); download(await r.blob(), 'turnos.csv'); };
  const max = Math.max(1, ...(s?.topServices ?? []).map((x: any) => x._count));
  const cols: Col<any>[] = [{ key: 'c', label: 'Canal', render: (n) => n.channel }, { key: 'e', label: 'Evento', render: (n) => n.event }, { key: 'r', label: 'Destino', render: (n) => n.recipient }, { key: 'x', label: 'Error', render: (n) => <span className="text-xs text-red-600 dark:text-red-400">{n.lastError}</span> },
    { key: 'a', label: '', align: 'right', render: (n) => <button className="text-blue-600 hover:underline dark:text-blue-400" onClick={() => retry(n.id)}>Reintentar</button> }];
  return (<Split right={<Card className="space-y-2"><div className="text-sm font-medium text-gray-900 dark:text-white">Opciones</div>
      <Btn className="w-full" onClick={() => go('agenda', { pending: true, n: Date.now() })}>Ver solicitudes pendientes</Btn>
      <Btn ghost className="w-full" onClick={exportCsv}><Download size={15} />Exportar turnos (CSV)</Btn>
      <Btn ghost className="w-full" onClick={() => go('ajustes')}>Configurar avisos</Btn>
      <Btn ghost className="w-full" disabled={!failed.length} onClick={async () => { for (const n of failed) await call(`/notifications/${n.id}/retry`, { method: 'POST' }).catch(() => {}); load(); toast('Se reintentarán todos'); }}>Reintentar todos los fallidos</Btn></Card>}>
    <SectionTitle sub="Estadísticas y avisos que no se pudieron enviar">Resumen</SectionTitle>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{(s?.byStatus ?? []).map((x: any) => <Card key={x.status}><StatusBadge s={x.status} /><div className="mt-2 text-3xl font-light text-gray-900 dark:text-white">{x._count}</div></Card>)}{s && !s.byStatus.length && <p className="text-sm text-gray-500">Todavía no hay turnos.</p>}</div>
    <Card className="space-y-3"><h3 className="font-semibold text-gray-900 dark:text-white">Servicios más pedidos</h3>
      {(s?.topServices ?? []).map((x: any) => <div key={x.serviceName}><div className="flex justify-between text-sm text-gray-700 dark:text-gray-300"><span>{x.serviceName}</span><b>{x._count}</b></div><div className="mt-1 h-2 rounded bg-gray-200 dark:bg-gray-700"><div className="h-2 rounded bg-gradient-to-r from-blue-500 to-blue-700" style={{ width: `${(x._count / max) * 100}%` }} /></div></div>)}</Card>
    <div><h3 className="mb-2 font-semibold text-gray-900 dark:text-white">Avisos fallidos ({failed.length})</h3><DataTable cols={cols} rows={failed} empty="No hay avisos fallidos." /></div>
  </Split>);
}
