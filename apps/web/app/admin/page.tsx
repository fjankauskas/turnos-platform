'use client';
import { useCallback, useEffect, useState } from 'react';
import { BarChart3, CalendarDays, Clock, LogOut, Settings, Tag, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { Btn, NotifButton, Shell } from '@/lib/ui';
import { AuthScreen } from '@/components/admin/auth';
import { Agenda } from '@/components/admin/agenda';
import { Clientes } from '@/components/admin/clientes';
import { Servicios } from '@/components/admin/servicios';
import { Disponibilidad } from '@/components/admin/disponibilidad';
import { Ajustes } from '@/components/admin/ajustes';
import { Resumen } from '@/components/admin/resumen';

const MENU = [
  { key: 'agenda', label: 'Agenda', icon: <CalendarDays size={22} /> }, { key: 'clientes', label: 'Clientes', icon: <Users size={22} /> },
  { key: 'servicios', label: 'Servicios', icon: <Tag size={22} /> }, { key: 'disponibilidad', label: 'Horarios', icon: <Clock size={22} /> },
  { key: 'ajustes', label: 'Ajustes', icon: <Settings size={22} /> }, { key: 'resumen', label: 'Resumen', icon: <BarChart3 size={22} /> },
];
export default function Admin() {
  const [auth, setAuth] = useState<{ token: string; orgId: string } | null | undefined>(undefined);
  const [org, setOrg] = useState<any>(); const [section, setSection] = useState('agenda'); const [params, setParams] = useState<any>(); const [pending, setPending] = useState(0); const [tick, setTick] = useState(0);
  const [msg, setMsg] = useState<{ t: string; ok: boolean } | null>(null);
  useEffect(() => { const t = sessionStorage.getItem('t'), o = sessionStorage.getItem('o'); setAuth(t && o ? { token: t, orgId: o } : null); }, []);
  // Otra app del ecosistema puede abrir una sección puntual: /admin?seccion=servicios
  useEffect(() => { const s = new URLSearchParams(location.search).get('seccion'); if (s && ['agenda', 'clientes', 'servicios', 'disponibilidad', 'ajustes', 'resumen'].includes(s)) setSection(s); }, []);
  const call = useCallback(<T,>(path: string, init: RequestInit = {}) => api<T>(`/orgs/${auth!.orgId}${path}`, { ...init, token: auth!.token }), [auth]);
  const reloadOrg = useCallback(() => { if (auth) call<any>('').then(setOrg).catch(() => { sessionStorage.clear(); setAuth(null); }); }, [auth, call]);
  useEffect(reloadOrg, [reloadOrg]);
  // Actualización automática: cada 8 s se consulta una marca liviana; si cambió algún turno se recargan las pantallas (tick).
  useEffect(() => {
    if (!auth) return; const last: { v?: string | null; pending?: number } = {};
    const poll = async () => {
      if (document.hidden) return;
      try {
        const r = await call<{ v: string | null; pending: number }>('/pulse'); setPending(r.pending);
        if ('v' in last && r.v !== last.v) { setTick((t) => t + 1); if (r.pending > (last.pending ?? 0)) toast('Nueva solicitud de turno'); }
        last.v = r.v; last.pending = r.pending;
      } catch { /* sin conexión: se reintenta en el próximo ciclo */ }
    };
    poll(); const i = setInterval(poll, 8000); const vis = () => { if (!document.hidden) poll(); }; document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', vis); };
  }, [auth, call]);
  const toast = (t: string, ok = true) => { setMsg({ t, ok }); setTimeout(() => setMsg(null), 4000); };
  const go = (s: string, p?: any) => { setSection(s); setParams(p); };
  if (auth === undefined) return null;
  if (auth && !org) return null;
  if (!auth || !org) return <AuthScreen onAuth={(token, orgId) => { sessionStorage.setItem('t', token); if (orgId) { sessionStorage.setItem('o', orgId); setAuth({ token, orgId }); } else { setMsgOrg(); } }} />;
  function setMsgOrg() { alert('Tu cuenta todavía no tiene un negocio. Creá uno desde "Crear mi negocio".'); }
  const S = { call, org, go, params, toast, reloadOrg, tick };
  return (<>
    <Shell title={org.name} menu={MENU} active={section} onNav={(k) => go(k)}
      actions={<><a href={`/n/${org.slug}`} target="_blank" rel="noopener" className="text-sm text-blue-600 underline dark:text-blue-400">/n/{org.slug}</a>
        <NotifButton count={pending} label="Pendientes" onClick={() => go('agenda', { pending: true, n: Date.now() })} />
        <Btn ghost size="sm" onClick={() => { sessionStorage.clear(); location.reload(); }}><LogOut size={14} />Salir</Btn></>}>
      {section === 'agenda' && <Agenda {...S} />}
      {section === 'clientes' && <Clientes {...S} />}
      {section === 'servicios' && <Servicios {...S} />}
      {section === 'disponibilidad' && <Disponibilidad {...S} />}
      {section === 'ajustes' && <Ajustes {...S} />}
      {section === 'resumen' && <Resumen {...S} />}
    </Shell>
    {msg && <div role="status" className={`fixed bottom-4 right-4 z-[60] rounded-lg px-4 py-3 text-sm text-white shadow-lg ${msg.ok ? 'bg-green-600' : 'bg-red-600'}`}>{msg.t}</div>}</>);
}
