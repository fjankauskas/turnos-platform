'use client';
import { useEffect, useRef, useState } from 'react';
import { CalendarClock, ChevronLeft, ChevronRight, Info } from 'lucide-react';
import { api, hhmm } from '@/lib/api';
import { addDays, today } from '@/lib/time';
import { Btn, cx, Field, inputCls, Modal, ThemeToggle } from '@/lib/ui';
import { Captcha } from '@/lib/turnstile';

type Info = { name: string; description?: string; timezone: string; confirmMode: string; services: { id: string; name: string; durationMin: number; priceCents?: number; depositCents?: number }[]; professionals: { id: string; name: string; serviceIds?: string[] }[] };
type Slot = { time: string; professionalId: string };
const money = (c?: number | null) => (c ? '$' + (c / 100).toLocaleString('es-AR') : '');
const DOW = ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa'];
const dm = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
const offers = (p: Info['professionals'][number], svcId: string) => !p.serviceIds?.length || p.serviceIds.includes(svcId);   // sin serviceIds (API vieja) o vacío = ofrece todos

export default function Booking({ params }: { params: { slug: string } }) {
  const { slug } = params;
  const [info, setInfo] = useState<Info>(); const [tab, setTab] = useState<'servicio' | 'profesional'>('servicio');
  const [svc, setSvc] = useState(''); const [pro, setPro] = useState(''); const [date, setDate] = useState('');
  const [week, setWeek] = useState<Record<string, Slot[]>>({}); const [next, setNext] = useState<{ date: string; time: string } | null | undefined>(undefined); const [loading, setLoading] = useState(false);
  const [pick, setPick] = useState<{ date: string; time: string } | null>(null); const [wl, setWl] = useState(false);
  const [f, setF] = useState({ name: '', phone: '', email: '', consent: false }); const [tried, setTried] = useState(false); const [err, setErr] = useState(''); const [cap, setCap] = useState(''); const [busy, setBusy] = useState(false);
  const lastKey = useRef('');
  useEffect(() => { api<Info>(`/public/${slug}`).then((i) => { setInfo(i); setDate(today(i.timezone)); if (i.services.length === 1) setSvc(i.services[0].id); }).catch((e) => setErr(e.message)); }, [slug]);
  const wd = date ? new Date(date + 'T12:00:00Z').getUTCDay() : 0; const weekStart = date ? addDays(date, -((wd + 6) % 7)) : '';
  useEffect(() => {
    if (!svc || !weekStart) return; const key = `${svc}|${pro}`; const wantNext = lastKey.current !== key; lastKey.current = key; setLoading(true);
    api<{ days: Record<string, Slot[]>; next?: { date: string; time: string } | null }>(`/public/${slug}/agenda?serviceId=${svc}&from=${weekStart}${pro ? `&professionalId=${pro}` : ''}${wantNext ? '&next=1' : ''}`)
      .then((r) => { setWeek(r.days); if (r.next !== undefined) setNext(r.next); setErr(''); }).catch((e) => setErr(e.message)).finally(() => setLoading(false));
  }, [svc, pro, weekStart, slug]);
  if (!info) return <div className="p-8 text-gray-600 dark:text-gray-300">{err || 'Cargando…'}</div>;
  const tz = info.timezone; const multi = info.professionals.length > 1; const chosen = info.services.find((s) => s.id === svc); const proName = info.professionals.find((p) => p.id === pro)?.name;
  const prosForSvc = info.professionals.filter((p) => !svc || offers(p, svc)); const svcsForPro = info.services.filter((s) => !pro || offers(info.professionals.find((p) => p.id === pro)!, s.id));
  const pickSvc = (id: string) => { setSvc(id); if (pro && !offers(info.professionals.find((p) => p.id === pro)!, id)) setPro(''); setPick(null); };
  const pickPro = (id: string) => { setPro(id); if (id && svc && !offers(info.professionals.find((p) => p.id === id)!, svc)) setSvc(''); setPick(null); };
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)); const t0 = today(tz);
  const slotsOf = (d: string) => { const seen = new Set<string>(); return (week[d] ?? []).filter((s) => !seen.has(s.time) && !!seen.add(s.time)); };   // sin horarios repetidos entre profesionales
  const digits = f.phone.replace(/\D/g, ''); const errs: Record<string, string> = {};
  if (f.name.trim().length < 2) errs.name = 'Escribí tu nombre.';
  if (!/^[0-9+() -]+$/.test(f.phone) || digits.length < 8 || digits.length > 15) errs.phone = 'Ingresá un teléfono válido con código de área (solo números, mínimo 8 dígitos).';
  if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) errs.email = 'El correo no parece válido (ej: nombre@correo.com).';
  const noteConfirm = chosen?.depositCents ? `Para reservar se cobra una seña de ${money(chosen.depositCents)} por Mercado Pago; el turno se confirma al acreditarse el pago.` : info.confirmMode === 'AUTO' ? 'Tu turno se confirma al instante.' : 'El negocio debe aprobar tu solicitud: hasta entonces el turno NO está confirmado.';
  async function book() {
    setTried(true); if (Object.keys(errs).length || !pick) return; setBusy(true); setErr('');
    try { const r = await api<{ manageToken: string; paymentUrl?: string }>(`/public/${slug}/appointments`, { method: 'POST', body: JSON.stringify({ serviceId: svc, professionalId: pro || undefined, startsAt: pick.time, name: f.name, phone: f.phone, email: f.email || undefined, consentWhatsapp: f.consent, captcha: cap || undefined }) }); location.href = r.paymentUrl ?? `/t/${r.manageToken}`; }
    catch (e: any) { setErr(e.message); setBusy(false); }
  }
  async function joinWl() { setTried(true); if (errs.name || errs.phone) return; try { await api(`/public/${slug}/waitlist`, { method: 'POST', body: JSON.stringify({ serviceId: svc, date, name: f.name, phone: f.phone, captcha: cap || undefined }) }); setWl(false); setErr(''); alert('Te avisaremos por WhatsApp si se libera un horario.'); } catch (e: any) { setErr(e.message); } }
  const row = (label: string, control: React.ReactNode) => <div className="grid grid-cols-[6.5rem_1fr] items-center gap-3"><span className="text-sm text-gray-700 dark:text-gray-300">{label}</span>{control}</div>;
  const svcSel = row('Servicio', <select aria-label="Servicio" className={inputCls} value={svc} onChange={(e) => pickSvc(e.target.value)}><option value="">Seleccioná un servicio</option>{svcsForPro.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.durationMin} min{s.priceCents ? ` · ${money(s.priceCents)}` : ''}</option>)}</select>);
  const proSel = multi && row('Profesional', <select aria-label="Profesional" className={inputCls} value={pro} onChange={(e) => pickPro(e.target.value)}><option value="">{tab === 'profesional' ? 'Seleccioná un profesional' : 'Cualquiera'}</option>{prosForSvc.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>);
  const modalFooter = <><Btn tone="green" disabled={busy} onClick={book}>{chosen?.depositCents ? 'Confirmar y pagar la seña' : 'Confirmar reserva'}</Btn><Btn ghost onClick={() => { setPick(null); setErr(''); }}>Volver</Btn></>;
  const fields = (full: boolean) => (<>
    <Field label="Nombre"><input className={inputCls} maxLength={80} autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>{tried && errs.name && <p role="alert" className="-mt-2 text-xs text-red-600 dark:text-red-400">{errs.name}</p>}
    <Field label="Teléfono (WhatsApp)"><input className={inputCls} maxLength={20} inputMode="tel" autoComplete="tel" placeholder="1155551234" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>{tried && errs.phone && <p role="alert" className="-mt-2 text-xs text-red-600 dark:text-red-400">{errs.phone}</p>}
    {full && <><Field label="Correo (opcional)"><input type="email" className={inputCls} maxLength={120} autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>{tried && errs.email && <p role="alert" className="-mt-2 text-xs text-red-600 dark:text-red-400">{errs.email}</p>}
      <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300"><input type="checkbox" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} />Acepto recibir avisos por WhatsApp</label></>}
    <Captcha onToken={setCap} /></>);
  return (<div className="min-h-screen bg-gray-50 text-gray-900 dark:bg-gray-900 dark:text-gray-100"><div className="mx-auto max-w-6xl space-y-4 p-4">
    <header className="flex items-center justify-between gap-3 pt-2"><h1 className="text-3xl font-light tracking-tight">{info.name}</h1><ThemeToggle /></header>
    {info.description && <div className="flex items-start gap-3 rounded-lg border border-gray-700 bg-gray-800 p-4 text-sm text-gray-100"><Info className="mt-0.5 shrink-0" size={20} /><p>{info.description}</p></div>}
    {multi && <div className="grid grid-cols-2 overflow-hidden rounded-lg bg-gray-200 text-center text-sm dark:bg-gray-800" role="tablist">{(['servicio', 'profesional'] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setPick(null); }} className={cx('px-4 py-3 font-medium', tab === t ? 'bg-brand text-white' : 'text-gray-700 hover:bg-gray-300 dark:text-gray-300 dark:hover:bg-gray-700')}>Por {t}</button>)}</div>}
    <div className="grid gap-6 lg:grid-cols-[26rem_1fr]">
      <section className="space-y-4">
        <div className="space-y-3">{tab === 'profesional' && multi ? <>{proSel}{svcSel}</> : <>{svcSel}{proSel}</>}
          {row('Fecha', <input type="date" aria-label="Fecha" className={inputCls} value={date} min={t0} onChange={(e) => e.target.value && setDate(e.target.value)} />)}</div>
        {svc && (next ? <button onClick={() => setDate(next.date)} className="w-full rounded-lg border-l-4 border-brand bg-brand-50 p-3 text-left text-sm font-semibold text-blue-900 hover:brightness-95 dark:bg-blue-900/30 dark:text-blue-100">Próximo turno disponible: {next.date.split('-').reverse().join('/')} {hhmm(next.time, tz)}</button>
          : next === null ? <p className="rounded-lg border-l-4 border-yellow-500 bg-yellow-50 p-3 text-sm text-yellow-900 dark:bg-yellow-900/30 dark:text-yellow-100">No hay turnos disponibles en los próximos 30 días. <button className="underline" onClick={() => setWl(true)}>Avisarme si se libera uno</button></p> : null)}
        {chosen && <p className="text-xs text-gray-500 dark:text-gray-400">{noteConfirm}</p>}
        <div className="rounded-lg bg-gradient-to-r from-blue-500 via-blue-600 to-blue-700 p-6 text-white"><div className="text-2xl font-semibold">{info.name}</div><div className="text-sm opacity-90">Reservas online</div></div></section>
      <section aria-label="Horarios disponibles" className="min-w-0 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800">
        <div className="mb-2 flex items-center justify-between"><Btn ghost size="sm" aria-label="Semana anterior" disabled={weekStart <= addDays(t0, -((new Date(t0 + 'T12:00:00Z').getUTCDay() + 6) % 7))} onClick={() => setDate(addDays(weekStart, -7))}><ChevronLeft size={16} /></Btn>
          <span className="text-sm font-medium">Semana del {dm(days[0])} al {dm(days[6])}</span><Btn ghost size="sm" aria-label="Semana siguiente" onClick={() => setDate(addDays(weekStart, 7))}><ChevronRight size={16} /></Btn></div>
        <div className="max-h-[28rem] overflow-auto rounded-md"><div className="grid min-w-[40rem] grid-cols-7 gap-x-1.5">
          {days.map((d) => <div key={d} className={cx('sticky top-0 z-10 bg-white pb-2 text-center text-sm font-medium dark:bg-gray-800 border-b-2', d === date ? 'border-brand text-blue-700 dark:text-blue-300' : 'border-transparent text-gray-800 dark:text-gray-200')}>{DOW[new Date(d + 'T12:00:00Z').getUTCDay()]} {dm(d)}</div>)}
          {days.map((d) => <div key={'s' + d} className="flex flex-col gap-1.5 pt-2">{d < t0 ? null : slotsOf(d).map((s) => <button key={s.time} onClick={() => { setPick({ date: d, time: s.time }); setTried(false); }} className="w-full rounded-full bg-brand px-2 py-1 text-sm font-medium text-white hover:bg-brand-700 focus:outline-none focus:ring-4 focus:ring-blue-300 dark:focus:ring-blue-800">{hhmm(s.time, tz)}</button>)}</div>)}</div></div>
        {svc && Math.max(0, ...days.map((d) => slotsOf(d).length)) > 12 && <p className="pt-2 text-center text-xs text-gray-500">Deslizá hacia abajo para ver más horarios.</p>}
        {!svc && <p className="py-10 text-center text-sm text-gray-500">{tab === 'profesional' && !pro ? 'Elegí un profesional y un servicio para ver los horarios.' : 'Elegí un servicio para ver los horarios disponibles.'}</p>}
        {svc && !loading && days.every((d) => !slotsOf(d).length) && <div className="py-10 text-center text-sm text-gray-500">No hay horarios libres esta semana.{next && <> <button className="text-blue-600 underline dark:text-blue-400" onClick={() => setDate(next.date)}>Ir al próximo disponible</button></>}</div>}
        {loading && <p className="py-2 text-center text-xs text-gray-500">Buscando horarios…</p>}
        {err && !pick && <p role="alert" className="pt-2 text-sm text-red-600 dark:text-red-400">{err}</p>}</section></div>
    <footer className="pt-6 text-center text-xs text-gray-500">Usamos tus datos solo para gestionar tu turno. Podés pedir su eliminación al negocio.</footer></div>
    {pick && chosen && <Modal title="Confirmá tu turno" onClose={() => { setPick(null); setErr(''); }} footer={modalFooter}>
      <div className="rounded-lg bg-brand-50 p-3 text-sm text-blue-900 dark:bg-blue-900/30 dark:text-blue-100"><div className="flex items-center gap-2 font-semibold"><CalendarClock size={16} />{DOW[new Date(pick.date + 'T12:00:00Z').getUTCDay()]} {dm(pick.date)} · {hhmm(pick.time, tz)} hs</div><div>{chosen.name} ({chosen.durationMin} min){proName ? ` · ${proName}` : ''}{chosen.priceCents ? ` · ${money(chosen.priceCents)}` : ''}</div></div>
      {fields(true)}<p className="text-xs text-gray-500 dark:text-gray-400">{noteConfirm}</p>{err && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{err}</p>}</Modal>}
    {wl && <Modal title="Lista de espera" onClose={() => setWl(false)} footer={<><Btn onClick={joinWl}>Anotarme</Btn><Btn ghost onClick={() => setWl(false)}>Cancelar</Btn></>}>{fields(false)}{err && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{err}</p>}</Modal>}
  </div>);
}
