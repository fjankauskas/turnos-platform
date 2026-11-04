'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Btn, Card, Col, DataTable, SectionTitle, Shell, Split, inputCls } from '@/lib/ui';

/** Administración de plataforma: cuentas, planes y métricas. No muestra datos personales de clientes. */
export default function Platform() {
  const [t, setT] = useState(''); const [orgs, setOrgs] = useState<any[]>([]); const [stats, setStats] = useState<any>(); const [err, setErr] = useState('');
  useEffect(() => setT(sessionStorage.getItem('t') ?? ''), []);
  const load = () => { api<any[]>('/platform/orgs', { token: t }).then(setOrgs).catch(() => setErr('Acceso restringido a administradores de plataforma.')); api('/platform/stats', { token: t }).then(setStats).catch(() => {}); };
  useEffect(() => { if (t) load(); }, [t]);
  const patch = (id: string, b: any) => api(`/platform/orgs/${id}`, { method: 'PATCH', token: t, body: JSON.stringify(b) }).then(load);
  const cols: Col<any>[] = [{ key: 'n', label: 'Negocio', render: (o) => <><div className="text-gray-900 dark:text-white">{o.name}</div><div className="text-xs text-gray-500">/n/{o.slug}</div></> }, { key: 't', label: 'Turnos', align: 'right', render: (o) => o._count.appointments },
    { key: 'p', label: 'Plan', render: (o) => <select aria-label="Plan" className={inputCls + ' !w-auto !py-1.5'} value={o.plan} onChange={(e) => patch(o.id, { plan: e.target.value })}>{['FREE', 'PRO', 'PREMIUM'].map((p) => <option key={p}>{p}</option>)}</select> },
    { key: 's', label: 'Estado', render: (o) => (o.suspended ? 'Suspendido' : 'Activo') }, { key: 'a', label: '', align: 'right', render: (o) => <Btn size="sm" tone={o.suspended ? 'green' : 'red'} onClick={() => patch(o.id, { suspended: !o.suspended })}>{o.suspended ? 'Reactivar' : 'Suspender'}</Btn> }];
  return (<Shell title="Plataforma"><Split right={<Card className="space-y-2 text-sm text-gray-700 dark:text-gray-300"><div className="font-medium text-gray-900 dark:text-white">Métricas</div>{stats ? <><div>Negocios: <b>{stats.orgs}</b></div><div>Turnos: <b>{stats.appts}</b></div><div>Avisos fallidos: <b>{stats.failedNotifications}</b></div></> : <p>—</p>}</Card>}>
    <SectionTitle sub="Cuentas y planes">Negocios</SectionTitle>{err && <p role="alert" className="text-sm text-red-600">{err}</p>}<DataTable cols={cols} rows={orgs} empty="Sin negocios." /></Split></Shell>);
}
