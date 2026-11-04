'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, MessageCircle, Search } from 'lucide-react';
import { dayKey, hhmm } from '@/lib/api';
import { useList } from '@/lib/hooks';
import { addDays, dayStart, fmtDay, minutesOfDay, today, zonedToIso } from '@/lib/time';
import { Btn, Card, Col, DataTable, Field, FilterMenu, GridCol, GridItem, inputCls, Modal, SectionTitle, Split, Stepper, StatusBadge, STATUS_LABEL, TimeGrid } from '@/lib/ui';
import { S, waLink } from './types';

type View = 'dia' | 'semana' | 'mes' | 'lista';
type Range = [number, number];
/** Tramos abiertos de un profesional: su horario propio si tiene alguno; si no, el general (igual que el servidor). */
function openRanges(hours: any[], proId: string | null, weekday: number): Range[] {
  const own = proId ? hours.filter((h) => h.professionalId === proId) : []; const src = own.length ? own : hours.filter((h) => !h.professionalId);
  return src.filter((h) => h.weekday === weekday).map((h) => [h.startMin, h.endMin] as Range).sort((a, b) => a[0] - b[0]);
}
function gaps(open: Range[], from: number, to: number) { const out: { start: number; end: number }[] = []; let cur = from; for (const [s, e] of [...open].sort((a, b) => a[0] - b[0])) { if (s > cur) out.push({ start: cur, end: Math.min(s, to) }); cur = Math.max(cur, e); } if (cur < to) out.push({ start: cur, end: to }); return out.filter((g) => g.end > g.start); }
const TONE: Record<string, GridItem['tone']> = { PENDING: 'yellow', CONFIRMED: 'green', COMPLETED: 'blue', NO_SHOW: 'pink' };
export function Agenda({ call, org, go, params, toast, tick }: S) {
  const tz = org.timezone;
  const [view, setView] = useState<View>('dia'); const [day, setDay] = useState(today(tz));
  const [status, setStatus] = useState(''); const [pro, setPro] = useState(''); const [q, setQ] = useState(''); const [query, setQuery] = useState('');
  const [list, setList] = useState<any[]>([]); const [selId, setSelId] = useState<string | null>(null);
  const [reason, setReason] = useState<{ id: string; status: string } | null>(null); const [why, setWhy] = useState(''); const [move, setMove] = useState<any>(null); const [when, setWhen] = useState('');
  const { data: pros } = useList<any>(call, '/professionals'); const { data: hours } = useList<any>(call, '/hours'); const { data: blocks } = useList<any>(call, '/blocks');

  const span = useMemo(() => {
    if (query) return [addDays(day, -30), addDays(day, 60)];
    if (view === 'dia' || view === 'lista') return [day, addDays(day, 1)];
    if (view === 'semana') { const wd = new Date(day + 'T12:00:00Z').getUTCDay(); const s = addDays(day, -((wd + 6) % 7)); return [s, addDays(s, 7)]; }
    const s = day.slice(0, 8) + '01'; const d = new Date(s + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); return [s, d.toISOString().slice(0, 10)];
  }, [view, day]);
  const load = useCallback(() => call<any[]>(`/appointments?from=${dayStart(span[0], tz).toISOString()}&to=${dayStart(span[1], tz).toISOString()}${status ? `&status=${status}` : ''}${query ? `&q=${encodeURIComponent(query)}` : ''}`).then(setList).catch((e) => toast(e.message, false)), [call, span, tz, status, query]);
  useEffect(() => { load(); }, [load, tick]);   // tick: llegó un turno nuevo o cambió uno
  useEffect(() => {   // viene de la campana de pendientes o de otra sección
    if (!params?.pending) return;
    call<any[]>(`/appointments?status=PENDING&from=${new Date().toISOString()}&to=${new Date(Date.now() + 90 * 864e5).toISOString()}`).then((l) => { if (l[0]) { setView('dia'); setStatus(''); setDay(dayKey(l[0].startsAt, tz)); setSelId(l[0].id); } else toast('No hay solicitudes pendientes'); });
  }, [params]);

  const shown = list.filter((a) => !pro || a.professionalId === pro);
  const sel = list.find((a) => a.id === selId);
  const step = view === 'dia' || view === 'lista' ? 1 : view === 'semana' ? 7 : 31;
  const act = async (id: string, s: string, r?: string) => { try { await call(`/appointments/${id}/status`, { method: 'POST', body: JSON.stringify({ status: s, reason: r || undefined }) }); toast('Turno actualizado'); setReason(null); setWhy(''); load(); } catch (e: any) { toast(e.message, false); } };
  const resched = async () => { try { await call(`/appointments/${move.id}/reschedule`, { method: 'POST', body: JSON.stringify({ startsAt: zonedToIso(when, tz) }) }); toast('Turno reprogramado'); setMove(null); load(); } catch (e: any) { toast(e.message, false); } };

  const cols: Col<any>[] = [
    { key: 'h', label: 'Hora', render: (a) => <><div className="font-semibold text-gray-900 dark:text-white">{hhmm(a.startsAt, tz)}</div><div className="text-xs text-gray-500">{a.durationMin} min</div></> },
    { key: 'c', label: 'Cliente', render: (a) => <><div className="text-gray-900 dark:text-white">{a.customer.name}</div><div className="text-xs text-gray-500">{a.customer.phone}</div></> },
    { key: 's', label: 'Servicio', render: (a) => a.serviceName }, { key: 'p', label: 'Profesional', render: (a) => a.professional.name },
    { key: 'e', label: 'Estado', render: (a) => <StatusBadge s={a.status} /> },
  ];
  const counts = shown.reduce((m: Record<string, number>, a) => ({ ...m, [a.status]: (m[a.status] ?? 0) + 1 }), {});
  const days = Array.from({ length: 7 }, (_, i) => addDays(span[0], i));
  const title = query ? `Resultados para “${query}”` : view === 'dia' || view === 'lista' ? fmtDay(day) : view === 'semana' ? `Semana del ${fmtDay(span[0], { day: 'numeric', month: 'long' })}` : fmtDay(day, { month: 'long', year: 'numeric' });

  const right = sel ? (<>
    <Card className="space-y-3"><div className="flex items-start justify-between gap-2"><div><div className="text-lg font-semibold text-gray-900 dark:text-white">{hhmm(sel.startsAt, tz)} · {sel.customer.name}</div><div className="text-sm text-gray-500">{fmtDay(dayKey(sel.startsAt, tz), { weekday: 'long', day: 'numeric', month: 'long' })}</div></div><StatusBadge s={sel.status} /></div>
      <dl className="space-y-1 text-sm text-gray-700 dark:text-gray-300"><div>Servicio: <b>{sel.serviceName}</b> ({sel.durationMin} min)</div><div>Profesional: <b>{sel.professional.name}</b></div><div>Teléfono: {sel.customer.phone}</div>{sel.customer.email && <div>Correo: {sel.customer.email}</div>}{sel.customerNotes && <div>Notas: {sel.customerNotes}</div>}</dl>
      <div className="flex flex-wrap gap-2 text-xs"><Btn ghost size="sm" onClick={() => go('clientes', { customerId: sel.customerId })}>Ver cliente</Btn><Btn ghost size="sm" onClick={() => go('servicios', { edit: sel.serviceId })}>Editar servicio</Btn><Btn ghost size="sm" onClick={() => go('disponibilidad')}>Horarios</Btn></div></Card>
    <Card className="space-y-2"><div className="text-sm font-medium text-gray-900 dark:text-white">Acciones</div>
      {sel.status === 'PENDING' && <div className="grid grid-cols-2 gap-2"><Btn tone="green" onClick={() => act(sel.id, 'CONFIRMED')}>Aceptar</Btn><Btn tone="red" onClick={() => setReason({ id: sel.id, status: 'REJECTED' })}>Rechazar</Btn></div>}
      {['PENDING', 'CONFIRMED'].includes(sel.status) && <div className="grid grid-cols-2 gap-2"><Btn ghost onClick={() => { setMove(sel); setWhen(''); }}>Reprogramar</Btn><Btn ghost onClick={() => setReason({ id: sel.id, status: 'CANCELLED_BUSINESS' })}>Cancelar</Btn></div>}
      {sel.status === 'CONFIRMED' && <div className="grid grid-cols-2 gap-2"><Btn tone="teal" onClick={() => act(sel.id, 'COMPLETED')}>Asistió</Btn><Btn tone="pink" onClick={() => act(sel.id, 'NO_SHOW')}>No vino</Btn></div>}
      <a target="_blank" rel="noopener" href={waLink(sel.customer.phone, `Hola ${sel.customer.name}, te escribimos por tu turno de ${sel.serviceName} el ${fmtDay(dayKey(sel.startsAt, tz))} a las ${hhmm(sel.startsAt, tz)} hs.`)} className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-gray-300 px-4 py-2.5 text-sm text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"><MessageCircle size={15} />Escribir por WhatsApp</a>
      {sel.status === 'PENDING' && <p className="text-xs text-gray-500">Las solicitudes se aprueban a mano. <button className="text-blue-600 underline dark:text-blue-400" onClick={() => go('ajustes')}>Cambiar modo de confirmación</button></p>}</Card>
    <Card className="space-y-1"><div className="mb-1 text-sm font-medium text-gray-900 dark:text-white">Avisos al cliente</div>
      {sel.jobs?.length ? sel.jobs.map((j: any) => <div key={j.id} className="flex items-start justify-between gap-2 text-xs"><span className="text-gray-700 dark:text-gray-300">{j.channel === 'EMAIL' ? 'Correo' : 'WhatsApp'} · {({ new_request: 'Solicitud recibida', confirmed: 'Confirmación', rejected: 'Rechazo', cancelled: 'Cancelación', rescheduled: 'Reprogramación', reminder: 'Recordatorio', waitlist: 'Lista de espera' } as Record<string, string>)[j.event] ?? j.event}</span>
        <span className={j.status === 'SENT' ? 'text-green-600 dark:text-green-400' : j.status === 'FAILED' ? 'text-red-600 dark:text-red-400' : 'text-yellow-700 dark:text-yellow-400'} title={j.lastError ?? ''}>{j.status === 'SENT' ? 'Enviado' : j.status === 'FAILED' ? 'Falló' : 'En cola'}</span></div>) : <p className="text-xs text-gray-500">No se enviaron avisos automáticos a este cliente (falta su correo o su aceptación de WhatsApp, o están desactivados).</p>}</Card>
    <Card><div className="mb-3 text-sm font-medium text-gray-900 dark:text-white">Historial</div>
      <Stepper steps={sel.events.map((e: any, i: number) => ({ title: STATUS_LABEL[e.toStatus] ?? e.toStatus, sub: `${new Date(e.at).toLocaleString('es-AR', { timeZone: tz, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${e.detail ? ' · ' + e.detail : ''}`, state: i === sel.events.length - 1 ? 'current' : 'done' }))} /></Card></>) : (
    <Card className="space-y-3"><div className="text-sm font-medium text-gray-900 dark:text-white">Resumen de {view === 'dia' ? 'hoy' : view === 'semana' ? 'la semana' : 'el mes'}</div>
      {Object.keys(counts).length ? Object.entries(counts as Record<string, number>).map(([s, n]) => <div key={s} className="flex items-center justify-between text-sm"><StatusBadge s={s} /><b className="text-gray-900 dark:text-white">{n}</b></div>) : <p className="text-sm text-gray-500">Sin turnos en este período.</p>}
      <p className="text-xs text-gray-500">Seleccioná un turno de la lista para ver sus datos y opciones.</p></Card>);

  // ---- datos de la agenda tipo calendario ----
  const visible = shown.filter((a) => status || !['REJECTED', 'CANCELLED_CUSTOMER', 'CANCELLED_BUSINESS'].includes(a.status));
  const gridMode = (view === 'dia' || view === 'semana') && !query;
  const colDefs: { id: string; label: string; sub?: string; proId: string | null; date: string; today?: boolean; avatar?: string }[] = view === 'semana'
    ? days.map((d) => ({ id: d, label: fmtDay(d, { weekday: 'short' }).replace('.', ''), avatar: String(+d.slice(8)), proId: null, date: d, today: d === today(tz), sub: `${visible.filter((a) => dayKey(a.startsAt, tz) === d).length} turnos` }))
    : (() => { const base = pros.filter((p: any) => !pro || p.id === pro); const extra = [...new Set(visible.map((a) => a.professionalId))].filter((id) => !pros.some((p: any) => p.id === id)); return [...base.map((p: any) => ({ id: p.id, label: p.name, proId: p.id as string | null, date: day, today: day === today(tz), sub: `${visible.filter((a) => a.professionalId === p.id).length} turnos` })), ...extra.map((id) => ({ id: id as string, label: 'Otro', proId: null, date: day }))]; })();
  const items: GridItem[] = visible.map((a) => { const st = minutesOfDay(a.startsAt, tz); return { id: a.id, col: view === 'semana' ? dayKey(a.startsAt, tz) : a.professionalId, start: st, end: st + (a.durationMin || 30), title: a.customer.name, sub: view === 'semana' ? `${a.serviceName} · ${a.professional.name}` : a.serviceName, tone: TONE[a.status] ?? 'gray' }; });
  const offFor = (c: (typeof colDefs)[number], f: number, t: number) => {
    const wd = new Date(c.date + 'T12:00:00Z').getUTCDay(); const ds = dayStart(c.date, tz).getTime();
    const open = c.proId ? openRanges(hours, c.proId, wd) : (view === 'semana' ? pros.flatMap((p: any) => openRanges(hours, p.id, wd)) : []);
    const out = gaps(open, f, t).map((g) => ({ ...g, label: open.length ? 'No disponible' : 'Cerrado' }));
    for (const b of blocks) { if (b.professionalId && c.proId && b.professionalId !== c.proId) continue; if (b.professionalId && !c.proId) continue; const s0 = Math.max(f, Math.round((new Date(b.startsAt).getTime() - ds) / 60000)), e0 = Math.min(t, Math.round((new Date(b.endsAt).getTime() - ds) / 60000)); if (e0 > s0) out.push({ start: s0, end: e0, label: b.reason || 'No disponible' }); }
    return out;
  };
  const allOpen = colDefs.flatMap((c) => openRanges(hours, c.proId, new Date(c.date + 'T12:00:00Z').getUTCDay()).concat(c.proId ? [] : pros.flatMap((p: any) => openRanges(hours, p.id, new Date(c.date + 'T12:00:00Z').getUTCDay()))));
  const lo = Math.min(8 * 60, ...allOpen.map((r) => r[0]), ...items.map((i) => i.start)), hi = Math.max(20 * 60, ...allOpen.map((r) => r[1]), ...items.map((i) => i.end));
  const gFrom = Math.floor(lo / 60) * 60, gTo = Math.min(24 * 60, Math.ceil(hi / 60) * 60);
  const gridCols: GridCol[] = colDefs.map((c) => ({ id: c.id, label: c.label, sub: c.sub, avatar: c.avatar, today: c.today, off: offFor(c, gFrom, gTo) }));
  const nowMin = minutesOfDay(new Date().toISOString(), tz);
  const listCols: Col<any>[] = query ? [{ key: 'f', label: 'Fecha', render: (a) => fmtDay(dayKey(a.startsAt, tz), { day: 'numeric', month: 'short' }) }, ...cols] : cols;

  return (<Split right={right}>
    <SectionTitle sub={`${shown.length} turnos`}>Agenda · <span className="capitalize">{title}</span></SectionTitle>
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex rounded-lg border border-gray-300 dark:border-gray-600" role="group" aria-label="Vista">{(['dia', 'semana', 'mes', 'lista'] as View[]).map((v) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)} className={`px-3 py-2 text-sm capitalize first:rounded-l-lg last:rounded-r-lg ${view === v ? 'bg-brand text-white' : 'bg-white text-gray-700 hover:bg-gray-100 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700'}`}>{v === 'dia' ? 'día' : v}</button>)}</div>
      <Btn ghost size="sm" aria-label="Anterior" onClick={() => setDay(addDays(day, -step))}><ChevronLeft size={16} /></Btn>
      <input type="date" aria-label="Fecha" className={inputCls + ' !w-auto'} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
      <Btn ghost size="sm" aria-label="Siguiente" onClick={() => setDay(addDays(day, step))}><ChevronRight size={16} /></Btn>
      <Btn ghost size="sm" onClick={() => setDay(today(tz))}>Hoy</Btn></div>
    <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); if (q.trim()) setView('lista'); else if (view === 'lista') setView('dia'); }}>
      <div className="relative flex-1"><Search size={16} className="absolute left-3 top-3 text-gray-400" /><input className={inputCls + ' !pl-9'} placeholder="Buscar por cliente, teléfono o servicio…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <FilterMenu label="Estado" value={status} onChange={setStatus} options={[{ value: '', label: 'Todos los estados' }, ...Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label }))]} />
      <FilterMenu label="Profesional" value={pro} onChange={setPro} options={[{ value: '', label: 'Todos' }, ...pros.map((p: any) => ({ value: p.id, label: p.name }))]} />
      <Btn type="submit">Buscar</Btn></form>
    {gridMode && (colDefs.length ? <TimeGrid cols={gridCols} items={items} from={gFrom} to={gTo} selected={selId} onSelect={setSelId} nowMin={nowMin} /> : <p className="text-sm text-gray-500">Todavía no hay profesionales: creá uno en Servicios y equipo.</p>)}
    {gridMode && !visible.length && <p className="text-sm text-gray-500">No hay turnos en este período.</p>}
    {(view === 'lista' || query) && <DataTable cols={listCols} rows={shown} selected={selId} onSelect={(a) => setSelId(a.id)} empty={query ? 'No hay resultados.' : 'No hay turnos para este día.'} />}
    {view === 'mes' && !query && <div className="grid grid-cols-7 gap-1 text-center text-sm">{['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'].map((d) => <b key={d} className="py-1 text-gray-500">{d}</b>)}
      {Array.from({ length: new Date(span[0] + 'T12:00:00Z').getUTCDay() }, (_, i) => <span key={'p' + i} />)}
      {Array.from({ length: new Date(+span[0].slice(0, 4), +span[0].slice(5, 7), 0).getDate() }, (_, i) => addDays(span[0], i)).map((d) => { const r = shown.filter((a) => dayKey(a.startsAt, tz) === d && ['PENDING', 'CONFIRMED'].includes(a.status)); const p = r.filter((a) => a.status === 'PENDING').length;
        return <button key={d} onClick={() => { setDay(d); setView('dia'); }} className={`rounded-lg border p-2 hover:border-blue-500 dark:border-gray-700 ${d === today(tz) ? 'border-blue-500' : 'border-gray-200'} bg-white dark:bg-gray-800`}><div className="text-gray-900 dark:text-white">{+d.slice(8)}</div><div className="text-xs text-gray-500">{r.length || ''}{p ? <span className="text-yellow-600"> ·{p}!</span> : ''}</div></button>; })}</div>}
    {reason && <Modal title={reason.status === 'REJECTED' ? 'Rechazar solicitud' : 'Cancelar turno'} onClose={() => setReason(null)} footer={<><Btn tone="red" onClick={() => act(reason.id, reason.status, why)}>Confirmar</Btn><Btn ghost onClick={() => setReason(null)}>Volver</Btn></>}><Field label="Motivo (opcional)"><input className={inputCls} value={why} onChange={(e) => setWhy(e.target.value)} /></Field></Modal>}
    {move && <Modal title="Reprogramar turno" onClose={() => setMove(null)} footer={<><Btn disabled={!when} onClick={resched}>Reprogramar</Btn><Btn ghost onClick={() => setMove(null)}>Cancelar</Btn></>}><Field label={`Nueva fecha y hora (${tz})`}><input type="datetime-local" className={inputCls} value={when} onChange={(e) => setWhen(e.target.value)} /></Field><p className="text-xs text-gray-500">Se valida contra horarios, bloqueos y otros turnos.</p></Modal>}
  </Split>);
}
