'use client';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { CalendarClock, CalendarPlus, Camera, ChevronLeft, ChevronRight, Clapperboard, Globe, Info, MapPin, MessageCircle, Phone, Star, Users, X, Image as ImageIcon } from 'lucide-react';
import { api, hhmm, mediaUrl } from '@/lib/api';
import { addDays, today } from '@/lib/time';
import { Btn, cx, Field, inputCls, Modal, ThemeToggle } from '@/lib/ui';
import { Captcha } from '@/lib/turnstile';
import { waLink } from '@/components/admin/types';
import { TurnoModal } from '@/components/turno-modal';

type Pro = { id: string; name: string; photoUrl?: string | null; serviceIds?: string[] };
type Profile = { logoUrl?: string | null; coverUrls?: string[]; reelUrls?: string[]; contactPhone?: string | null; address?: string | null; instagramUrl?: string | null; websiteUrl?: string | null; googleMapsUrl?: string | null; hasReviews?: boolean };
type Info = { name: string; description?: string; timezone: string; confirmMode: string; notify?: { email: boolean; whatsapp: boolean }; services: { id: string; name: string; durationMin: number; priceCents?: number; depositCents?: number }[]; professionals: Pro[]; profile?: Profile };
type Slot = { time: string; professionalId: string };
type Reviews = { source: 'google' | 'manual'; rating?: number; count?: number; url?: string | null; items: { author: string; rating: number; text: string; when?: string }[] };
const money = (c?: number | null) => (c ? '$' + (c / 100).toLocaleString('es-AR') : '');
const DOW = ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa'];
const dm = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
const offers = (p: Pro, svcId: string) => !p.serviceIds?.length || p.serviceIds.includes(svcId);   // sin serviceIds o vacío = ofrece todos

/* ---- piezas reutilizables ---- */
function Carousel({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null); const go = (d: number) => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.8, behavior: 'smooth' });
  const btn = 'absolute top-1/2 z-10 -translate-y-1/2 rounded-full bg-white/90 p-2 text-gray-800 shadow hover:bg-white dark:bg-gray-800/90 dark:text-gray-100';
  return (<div className="relative"><div ref={ref} role="region" aria-label={label} tabIndex={0} className="flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth pb-2">{children}</div>
    <button aria-label="Anterior" onClick={() => go(-1)} className={cx(btn, 'left-1')}><ChevronLeft size={18} /></button><button aria-label="Siguiente" onClick={() => go(1)} className={cx(btn, 'right-1')}><ChevronRight size={18} /></button></div>);
}
const Stars = ({ n }: { n: number }) => <span role="img" aria-label={`${n} de 5 estrellas`} className="inline-flex">{Array.from({ length: 5 }, (_, i) => <Star key={i} size={14} className={i < Math.round(n) ? 'fill-yellow-400 text-yellow-400' : 'text-gray-300 dark:text-gray-600'} />)}</span>;
const Section = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => <section id={id} data-section className="scroll-mt-16 space-y-3"><h2 className="text-xl font-semibold text-gray-900 dark:text-white">{title}</h2>{children}</section>;
const reelSrc = (u: string) => { const m = /instagram\.com\/(reel|p|tv)\/([A-Za-z0-9_-]+)/.exec(u); return m ? `https://www.instagram.com/${m[1]}/${m[2]}/embed` : ''; };

export default function Booking({ params }: { params: { slug: string } }) {
  const { slug } = params;
  const [info, setInfo] = useState<Info>(); const [tab, setTab] = useState<'servicio' | 'profesional'>('servicio');
  const [svc, setSvc] = useState(''); const [pro, setPro] = useState(''); const [date, setDate] = useState('');
  const [week, setWeek] = useState<Record<string, Slot[]>>({}); const [next, setNext] = useState<{ date: string; time: string } | null | undefined>(undefined); const [loading, setLoading] = useState(false);
  const [pick, setPick] = useState<{ date: string; time: string } | null>(null); const [wl, setWl] = useState(false); const [reviews, setReviews] = useState<Reviews | null>(null);
  const [f, setF] = useState({ name: '', phone: '', email: '', consent: false }); const [tried, setTried] = useState(false); const [err, setErr] = useState(''); const [cap, setCap] = useState(''); const [busy, setBusy] = useState(false);
  const [turno, setTurno] = useState<string | null>(null); const [payUrl, setPayUrl] = useState(''); const [justBooked, setJustBooked] = useState(false); const [refresh, setRefresh] = useState(0); const [sent, setSent] = useState<{ email?: string; whatsapp?: string }>({});
  const [banner, setBanner] = useState(true); const [active, setActive] = useState('reservar'); const lastKey = useRef('');
  useEffect(() => { api<Info>(`/public/${slug}`).then((i) => { setInfo(i); setDate(today(i.timezone)); if (i.services.length === 1) setSvc(i.services[0].id); if (i.profile?.hasReviews) api<Reviews>(`/public/${slug}/reviews`).then(setReviews).catch(() => {}); }).catch((e) => setErr(e.message)); setBanner(sessionStorage.getItem('banner-' + slug) !== 'x');
    const t = new URLSearchParams(location.search).get('turno'); if (t && /^[a-f0-9]{64}$/.test(t)) setTurno(t); }, [slug]);
  const wd = date ? new Date(date + 'T12:00:00Z').getUTCDay() : 0; const weekStart = date ? addDays(date, -((wd + 6) % 7)) : '';
  useEffect(() => {
    if (!svc || !weekStart) return; const key = `${svc}|${pro}`; const wantNext = lastKey.current !== key; lastKey.current = key; setLoading(true);
    api<{ days: Record<string, Slot[]>; next?: { date: string; time: string } | null }>(`/public/${slug}/agenda?serviceId=${svc}&from=${weekStart}${pro ? `&professionalId=${pro}` : ''}${wantNext ? '&next=1' : ''}`)
      .then((r) => { setWeek(r.days); if (r.next !== undefined) setNext(r.next); setErr(''); }).catch((e) => setErr(e.message)).finally(() => setLoading(false));
  }, [svc, pro, weekStart, slug, refresh]);
  useEffect(() => {   // renueva la disponibilidad cada minuto (solo si el cliente no está eligiendo o confirmando)
    const i = setInterval(() => { if (!document.hidden && !pick && !turno && !wl) setRefresh((x) => x + 1); }, 60_000); return () => clearInterval(i);
  }, [pick, turno, wl]);
  useEffect(() => {   // resalta en el menú lateral la sección visible
    const els = Array.from(document.querySelectorAll<HTMLElement>('[data-section]')); if (!els.length) return;
    const io = new IntersectionObserver((es) => { const v = es.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]; if (v) setActive(v.target.id); }, { threshold: [0.25, 0.6] });
    els.forEach((e) => io.observe(e)); return () => io.disconnect();
  }, [info, reviews]);
  if (!info) return <div className="p-8 text-gray-600 dark:text-gray-300">{err || 'Cargando…'}</div>;

  const tz = info.timezone, pf = info.profile ?? {}; const multi = info.professionals.length > 1; const chosen = info.services.find((s) => s.id === svc); const proObj = info.professionals.find((p) => p.id === pro); const proName = proObj?.name;
  const covers = pf.coverUrls ?? [], reels = (pf.reelUrls ?? []).filter((u) => reelSrc(u)), phone = pf.contactPhone ?? '';
  const prosForSvc = info.professionals.filter((p) => !svc || offers(p, svc)); const svcsForPro = info.services.filter((s) => !proObj || offers(proObj, s.id));
  const pickSvc = (id: string) => { setSvc(id); if (proObj && !offers(proObj, id)) setPro(''); setPick(null); };
  const pickPro = (id: string) => { const p = info.professionals.find((x) => x.id === id); setPro(id); if (p && svc && !offers(p, svc)) setSvc(''); setPick(null); };
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)); const t0 = today(tz);
  const slotsOf = (d: string) => { const seen = new Set<string>(); return (week[d] ?? []).filter((s) => !seen.has(s.time) && !!seen.add(s.time)); };
  const digits = f.phone.replace(/\D/g, ''); const errs: Record<string, string> = {};
  if (f.name.trim().length < 2) errs.name = 'Escribí tu nombre.';
  if (!/^[0-9+() -]+$/.test(f.phone) || digits.length < 8 || digits.length > 15) errs.phone = 'Ingresá un teléfono válido con código de área (solo números, mínimo 8 dígitos).';
  if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) errs.email = 'El correo no parece válido (ej: nombre@correo.com).';
  const noteConfirm = chosen?.depositCents ? `Para reservar se cobra una seña de ${money(chosen.depositCents)} por Mercado Pago; el turno se confirma al acreditarse el pago.` : info.confirmMode === 'AUTO' ? 'Tu turno se confirma al instante.' : 'El negocio debe aprobar tu solicitud: hasta entonces el turno NO está confirmado.';
  const mapsHref = pf.googleMapsUrl || (pf.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pf.address)}` : '');
  const hasContact = !!(phone || pf.address || pf.instagramUrl || pf.websiteUrl);
  const rail = [{ id: 'reservar', label: 'Reservar', icon: <CalendarPlus size={22} />, show: true }, { id: 'equipo', label: 'Equipo', icon: <Users size={22} />, show: multi || info.professionals.some((p) => p.photoUrl) },
    { id: 'fotos', label: 'Fotos', icon: <ImageIcon size={22} />, show: covers.length > 0 }, { id: 'resenas', label: 'Reseñas', icon: <Star size={22} />, show: !!reviews?.items.length },
    { id: 'reels', label: 'Reels', icon: <Clapperboard size={22} />, show: reels.length > 0 }, { id: 'contacto', label: 'Contacto', icon: <MapPin size={22} />, show: hasContact }].filter((r) => r.show);

  async function book() {
    setTried(true); if (Object.keys(errs).length || !pick) return; setBusy(true); setErr('');
    try { const r = await api<{ manageToken: string; paymentUrl?: string; notify?: { email: boolean; whatsapp: boolean } }>(`/public/${slug}/appointments`, { method: 'POST', body: JSON.stringify({ serviceId: svc, professionalId: pro || undefined, startsAt: pick.time, name: f.name, phone: f.phone, email: f.email || undefined, consentWhatsapp: f.consent, captcha: cap || undefined }) }); setPick(null); setBusy(false); setTried(false); setPayUrl(r.paymentUrl ?? ''); setSent({ email: r.notify?.email ? f.email : undefined, whatsapp: r.notify?.whatsapp ? f.phone : undefined }); setJustBooked(true); setTurno(r.manageToken); history.replaceState(null, '', `?turno=${r.manageToken}`); lastKey.current = ''; setRefresh((x) => x + 1); }
    catch (e: any) { setErr(e.message); setBusy(false); }
  }
  async function joinWl() { setTried(true); if (errs.name || errs.phone) return; try { await api(`/public/${slug}/waitlist`, { method: 'POST', body: JSON.stringify({ serviceId: svc, date, name: f.name, phone: f.phone, captcha: cap || undefined }) }); setWl(false); setErr(''); alert('Te avisaremos por WhatsApp si se libera un horario.'); } catch (e: any) { setErr(e.message); } }
  const row = (label: string, control: ReactNode) => <div className="grid grid-cols-[6.5rem_1fr] items-center gap-3"><span className="text-sm text-gray-700 dark:text-gray-300">{label}</span>{control}</div>;
  const svcSel = row('Servicio', <select aria-label="Servicio" className={inputCls} value={svc} onChange={(e) => pickSvc(e.target.value)}><option value="">Seleccioná un servicio</option>{svcsForPro.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.durationMin} min{s.priceCents ? ` · ${money(s.priceCents)}` : ''}</option>)}</select>);
  const proSel = multi && row('Profesional', <select aria-label="Profesional" className={inputCls} value={pro} onChange={(e) => pickPro(e.target.value)}><option value="">{tab === 'profesional' ? 'Seleccioná un profesional' : 'Cualquiera'}</option>{prosForSvc.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>);
  const fields = (full: boolean) => (<>
    <Field label="Nombre"><input className={inputCls} maxLength={80} autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>{tried && errs.name && <p role="alert" className="-mt-2 text-xs text-red-600 dark:text-red-400">{errs.name}</p>}
    <Field label={info.notify?.whatsapp ? 'Teléfono (WhatsApp)' : 'Teléfono'}><input className={inputCls} maxLength={20} inputMode="tel" autoComplete="tel" placeholder="1155551234" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>{tried && errs.phone && <p role="alert" className="-mt-2 text-xs text-red-600 dark:text-red-400">{errs.phone}</p>}
    {full && <><Field label={info.notify?.email ? 'Correo (para recibir la confirmación)' : 'Correo (opcional)'}><input type="email" className={inputCls} maxLength={120} autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>{tried && errs.email && <p role="alert" className="-mt-2 text-xs text-red-600 dark:text-red-400">{errs.email}</p>}
      {info.notify?.email && !f.email && <p className="-mt-2 text-xs text-gray-500">Si lo dejás vacío no recibirás el aviso por correo.</p>}
      {info.notify?.whatsapp && <label className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300"><input type="checkbox" className="mt-1" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} />Quiero recibir la confirmación y los recordatorios por WhatsApp</label>}
      {!info.notify?.email && !info.notify?.whatsapp && <p className="text-xs text-gray-500">Este negocio no envía avisos automáticos: guardá el enlace de tu turno para verlo después.</p>}</>}
    <Captcha onToken={setCap} /></>);
  const navLink = (r: (typeof rail)[number], mobile?: boolean) => <a key={r.id} href={`#${r.id}`} title={r.label} aria-label={r.label} aria-current={active === r.id ? 'true' : undefined}
    className={cx('flex items-center justify-center rounded-lg', mobile ? 'shrink-0 gap-1.5 px-3 py-2 text-sm' : 'h-12 w-12', active === r.id ? 'bg-gray-900 text-white dark:bg-gray-700' : 'text-gray-700 hover:bg-white dark:text-gray-300 dark:hover:bg-gray-700')}>{mobile ? <>{r.label}</> : r.icon}</a>;
  const lnk = 'flex items-center gap-2 rounded hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-white';
  const ghostLink = 'inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-800 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700';

  return (<div className="min-h-screen bg-gray-50 text-gray-900 dark:bg-gray-900 dark:text-gray-100">
    <nav aria-label="Secciones" className="fixed inset-y-0 left-0 z-30 hidden w-[4.5rem] flex-col items-center gap-2 bg-brand-50 py-4 md:flex dark:bg-gray-800">{rail.map((r) => navLink(r))}</nav>
    <nav aria-label="Secciones" className="sticky top-0 z-30 flex gap-1 overflow-x-auto bg-brand-50 p-2 md:hidden dark:bg-gray-800">{rail.map((r) => navLink(r, true))}</nav>
    <div className="md:pl-[4.5rem]"><div className="w-full space-y-4 px-4 py-4 lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">{pf.logoUrl && <img src={mediaUrl(pf.logoUrl)} alt={`Logo de ${info.name}`} className="h-12 w-12 shrink-0 rounded-lg bg-white object-contain p-0.5" />}
          <div className="min-w-0"><div className="text-sm text-gray-500 dark:text-gray-400">Nuevo turno en</div><h1 className="truncate text-2xl font-semibold tracking-tight sm:text-3xl">{info.name}</h1></div></div>
        <div className="flex flex-wrap items-center gap-2">
          {phone && <a className={ghostLink} href={waLink(phone, `Hola, quiero consultar por un turno en ${info.name}`)} target="_blank" rel="noopener"><MessageCircle size={16} /><span className="hidden sm:inline">WhatsApp</span></a>}
          {pf.instagramUrl && <a className={ghostLink} href={pf.instagramUrl} target="_blank" rel="noopener"><Camera size={16} /><span className="hidden sm:inline">Instagram</span></a>}
          {mapsHref && <a className={ghostLink} href={mapsHref} target="_blank" rel="noopener"><MapPin size={16} /><span className="hidden sm:inline">Cómo llegar</span></a>}<ThemeToggle /></div></header>
      {banner && (info.description || phone) && <div className="relative rounded-lg border border-gray-700 bg-gray-950 p-4 pr-10 text-white"><div className="flex items-start gap-3"><MessageCircle className="mt-0.5 shrink-0" size={26} />
        <div className="min-w-0 text-sm"><div className="text-base font-bold">¿No encontrás lo que buscás?</div><p>{info.description || `Escribinos por WhatsApp al ${phone}.`}</p>{info.description && phone && <p className="mt-1">Consultas por WhatsApp: <a className="underline" href={waLink(phone, 'Hola, quiero consultar')} target="_blank" rel="noopener">{phone}</a></p>}</div></div>
        <div className="mt-3 rounded bg-white px-2 py-1 text-xs text-gray-800"><b>TIP:</b> elegí primero el servicio y después el día: los horarios se actualizan solos.</div>
        <button aria-label="Cerrar aviso" className="absolute right-3 top-3 text-gray-300 hover:text-white" onClick={() => { setBanner(false); sessionStorage.setItem('banner-' + slug, 'x'); }}><X size={18} /></button></div>}
      {multi && <div className="grid grid-cols-2 overflow-hidden rounded-lg bg-gray-200 text-center text-sm dark:bg-gray-800" role="tablist">{(['servicio', 'profesional'] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setPick(null); }} className={cx('px-4 py-3 font-medium', tab === t ? 'bg-brand text-white' : 'text-gray-700 hover:bg-gray-300 dark:text-gray-300 dark:hover:bg-gray-700')}>Por {t}</button>)}</div>}

      <div id="reservar" data-section className="grid scroll-mt-16 gap-6 lg:grid-cols-[minmax(22rem,5fr)_7fr]">
        <div className="space-y-4">
          <div className="space-y-3">{tab === 'profesional' && multi ? <>{proSel}{svcSel}</> : <>{svcSel}{proSel}</>}{row('Fecha', <input type="date" aria-label="Fecha" className={inputCls} value={date} min={t0} onChange={(e) => e.target.value && setDate(e.target.value)} />)}</div>
          {proObj?.photoUrl && <div className="flex items-center gap-3 rounded-lg border border-gray-200 p-2 dark:border-gray-700"><img src={mediaUrl(proObj.photoUrl)} alt={proObj.name} className="h-12 w-12 rounded-full object-cover" /><span className="text-sm font-medium">{proObj.name}</span></div>}
          {svc && (next ? <button onClick={() => setDate(next.date)} className="w-full rounded-lg border-l-4 border-brand bg-brand-50 p-3 text-left text-sm font-semibold text-blue-900 hover:brightness-95 dark:bg-blue-900/30 dark:text-blue-100">Próximo turno disponible: {next.date.split('-').reverse().join('/')} {hhmm(next.time, tz)}</button>
            : next === null ? <p className="rounded-lg border-l-4 border-yellow-500 bg-yellow-50 p-3 text-sm text-yellow-900 dark:bg-yellow-900/30 dark:text-yellow-100">No hay turnos disponibles en los próximos 30 días. <button className="underline" onClick={() => setWl(true)}>Avisarme si se libera uno</button></p> : null)}
          {chosen && <p className="text-xs text-gray-500 dark:text-gray-400">{noteConfirm}</p>}
          <div className="overflow-hidden rounded-lg bg-gradient-to-r from-blue-500 via-blue-600 to-blue-700 text-white"><div className="flex items-center gap-4 p-5">{pf.logoUrl && <img src={mediaUrl(pf.logoUrl)} alt="" className="h-16 w-16 shrink-0 rounded-lg bg-white object-contain p-1" />}<div className="min-w-0"><div className="break-words text-2xl font-semibold">{info.name}</div><div className="text-sm opacity-90">Reservas online</div></div></div>
            {hasContact && <ul className="space-y-1 bg-black/25 px-5 py-3 text-xs">{phone && <li><a className={lnk} href={`tel:${phone.replace(/[^0-9+]/g, '')}`}><Phone size={13} />{phone}</a></li>}{pf.address && <li><a className={lnk} href={mapsHref} target="_blank" rel="noopener noreferrer"><MapPin size={13} />{pf.address}</a></li>}{pf.instagramUrl && <li><a className={lnk} href={pf.instagramUrl} target="_blank" rel="noopener noreferrer"><Camera size={13} /><span className="truncate">{pf.instagramUrl.replace(/^https?:\/\/(www\.)?/, '')}</span></a></li>}{pf.websiteUrl && <li><a className={lnk} href={pf.websiteUrl} target="_blank" rel="noopener noreferrer"><Globe size={13} /><span className="truncate">{pf.websiteUrl.replace(/^https?:\/\/(www\.)?/, '')}</span></a></li>}</ul>}</div></div>

        <section aria-label="Horarios disponibles" className="min-w-0 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800">
          <div className="mb-2 flex items-center justify-between"><Btn ghost size="sm" aria-label="Semana anterior" disabled={weekStart <= addDays(t0, -((new Date(t0 + 'T12:00:00Z').getUTCDay() + 6) % 7))} onClick={() => setDate(addDays(weekStart, -7))}><ChevronLeft size={16} /></Btn>
            <span className="text-sm font-medium">Semana del {dm(days[0])} al {dm(days[6])}</span><Btn ghost size="sm" aria-label="Semana siguiente" onClick={() => setDate(addDays(weekStart, 7))}><ChevronRight size={16} /></Btn></div>
          <div className="max-h-[28rem] overflow-auto rounded-md lg:max-h-[calc(100vh-19rem)] lg:min-h-[20rem]"><div className="grid min-w-[40rem] grid-cols-7 gap-x-1.5">
            {days.map((d) => <div key={d} className={cx('sticky top-0 z-10 border-b-2 bg-white pb-2 text-center text-sm font-medium dark:bg-gray-800', d === date ? 'border-brand text-blue-700 dark:text-blue-300' : 'border-transparent text-gray-800 dark:text-gray-200')}>{DOW[new Date(d + 'T12:00:00Z').getUTCDay()]} {dm(d)}</div>)}
            {days.map((d) => <div key={'s' + d} className="flex flex-col gap-1.5 pt-2">{d < t0 ? null : slotsOf(d).map((s) => <button key={s.time} onClick={() => { setPick({ date: d, time: s.time }); setTried(false); }} className="w-full rounded-full bg-brand px-2 py-1 text-sm font-medium text-white hover:bg-brand-700 focus:outline-none focus:ring-4 focus:ring-blue-300 dark:focus:ring-blue-800">{hhmm(s.time, tz)}</button>)}</div>)}</div></div>
          {svc && Math.max(0, ...days.map((d) => slotsOf(d).length)) > 12 && <p className="pt-2 text-center text-xs text-gray-500">Deslizá hacia abajo para ver más horarios.</p>}
          {!svc && <p className="py-10 text-center text-sm text-gray-500">{tab === 'profesional' && !pro ? 'Elegí un profesional y un servicio para ver los horarios.' : 'Elegí un servicio para ver los horarios disponibles.'}</p>}
          {svc && !loading && days.every((d) => !slotsOf(d).length) && <div className="py-10 text-center text-sm text-gray-500">No hay horarios libres esta semana.{next && <> <button className="text-blue-600 underline dark:text-blue-400" onClick={() => setDate(next.date)}>Ir al próximo disponible</button></>}</div>}
          {loading && <p className="py-2 text-center text-xs text-gray-500">Buscando horarios…</p>}{err && !pick && <p role="alert" className="pt-2 text-sm text-red-600 dark:text-red-400">{err}</p>}</section></div>

      {(multi || info.professionals.some((p) => p.photoUrl)) && <Section id="equipo" title="Nuestro equipo"><div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">{info.professionals.map((p) => <button key={p.id} onClick={() => { setTab('profesional'); pickPro(p.id); document.getElementById('reservar')?.scrollIntoView({ behavior: 'smooth' }); }} className="flex flex-col items-center gap-2 rounded-lg border border-gray-200 bg-white p-4 text-center hover:border-blue-500 dark:border-gray-700 dark:bg-gray-800">
        {p.photoUrl ? <img src={mediaUrl(p.photoUrl)} alt={p.name} loading="lazy" className="h-24 w-24 rounded-full object-cover" /> : <span className="flex h-24 w-24 items-center justify-center rounded-full bg-blue-100 text-3xl font-semibold text-blue-700 dark:bg-blue-900/50 dark:text-blue-200">{p.name.slice(0, 1).toUpperCase()}</span>}<span className="font-medium">{p.name}</span><span className="text-xs text-blue-600 dark:text-blue-400">Reservar con {p.name.split(' ')[0]}</span></button>)}</div></Section>}
      {covers.length > 0 && <Section id="fotos" title="Conocé el lugar"><Carousel label="Fotos del local">{covers.map((u, i) => <img key={u} src={mediaUrl(u)} alt={`Foto ${i + 1} de ${info.name}`} loading="lazy" className="h-56 w-auto max-w-[85vw] shrink-0 snap-start rounded-lg object-cover sm:h-72" />)}</Carousel></Section>}
      {!!reviews?.items.length && <Section id="resenas" title={reviews.source === 'google' ? 'Reseñas de Google' : 'Opiniones de clientes'}>
        <div className="flex flex-wrap items-center gap-3 text-sm">{reviews.rating != null && <><span className="text-3xl font-light">{reviews.rating.toFixed(1)}</span><Stars n={reviews.rating} />{reviews.count != null && <span className="text-gray-500">({reviews.count} reseñas)</span>}</>}{reviews.url && <a className="text-blue-600 underline dark:text-blue-400" href={reviews.url} target="_blank" rel="noopener">Ver en Google</a>}</div>
        <Carousel label="Reseñas">{reviews.items.map((r, i) => <figure key={i} className="w-72 shrink-0 snap-start rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800"><figcaption className="mb-2 flex items-center gap-2"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-100 text-sm font-semibold text-blue-700 dark:bg-blue-900/50 dark:text-blue-200">{(r.author || '?').slice(0, 1).toUpperCase()}</span><span className="min-w-0"><span className="block truncate text-sm font-medium">{r.author}</span>{r.when && <span className="text-xs text-gray-500">{r.when}</span>}</span></figcaption><Stars n={r.rating} /><blockquote className="mt-2 line-clamp-6 break-words text-sm text-gray-700 dark:text-gray-300">{r.text}</blockquote></figure>)}</Carousel></Section>}
      {reels.length > 0 && <Section id="reels" title="En Instagram"><Carousel label="Reels de Instagram">{reels.map((u) => <iframe key={u} src={reelSrc(u)} title="Reel de Instagram" loading="lazy" allowFullScreen sandbox="allow-scripts allow-same-origin allow-popups allow-presentation" className="h-[34rem] w-[19rem] shrink-0 snap-start rounded-lg border border-gray-200 bg-white dark:border-gray-700" />)}</Carousel></Section>}
      {hasContact && <Section id="contacto" title="Contacto"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {pf.address && <a className={cx(ghostLink, 'items-start')} href={mapsHref} target="_blank" rel="noopener"><MapPin size={16} className="mt-0.5 shrink-0" /><span className="break-words">{pf.address}</span></a>}{phone && <a className={ghostLink} href={waLink(phone, `Hola, quiero consultar por un turno en ${info.name}`)} target="_blank" rel="noopener"><Phone size={16} />{phone}</a>}
        {pf.instagramUrl && <a className={ghostLink} href={pf.instagramUrl} target="_blank" rel="noopener"><Camera size={16} />Instagram</a>}{pf.websiteUrl && <a className={ghostLink} href={pf.websiteUrl} target="_blank" rel="noopener"><Globe size={16} />Sitio web</a>}</div></Section>}
      <footer className="pt-6 text-center text-xs text-gray-500">Usamos tus datos solo para gestionar tu turno. Podés pedir su eliminación al negocio.<br />Reservas online con Turnos.</footer></div></div>
    {phone && <a aria-label="Escribir por WhatsApp" href={waLink(phone, `Hola, quiero consultar por un turno en ${info.name}`)} target="_blank" rel="noopener" className="fixed bottom-4 right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-green-500 text-white shadow-lg hover:bg-green-600"><MessageCircle size={28} /></a>}

    {pick && chosen && <Modal title="Confirmá tu turno" onClose={() => { setPick(null); setErr(''); }} footer={<><Btn tone="green" disabled={busy} onClick={book}>{chosen.depositCents ? 'Confirmar y pagar la seña' : 'Confirmar reserva'}</Btn><Btn ghost onClick={() => { setPick(null); setErr(''); }}>Volver</Btn></>}>
      <div className="rounded-lg bg-brand-50 p-3 text-sm text-blue-900 dark:bg-blue-900/30 dark:text-blue-100"><div className="flex items-center gap-2 font-semibold"><CalendarClock size={16} />{DOW[new Date(pick.date + 'T12:00:00Z').getUTCDay()]} {dm(pick.date)} · {hhmm(pick.time, tz)} hs</div><div>{chosen.name} ({chosen.durationMin} min){proName ? ` · ${proName}` : ''}{chosen.priceCents ? ` · ${money(chosen.priceCents)}` : ''}</div></div>
      {fields(true)}<p className="text-xs text-gray-500 dark:text-gray-400">{noteConfirm}</p>{err && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{err}</p>}</Modal>}
    {turno && <TurnoModal key={turno} token={turno} initialPayUrl={payUrl} justBooked={justBooked} sent={sent} onClose={() => { setSent({}); setTurno(null); setPayUrl(''); setJustBooked(false); history.replaceState(null, '', location.pathname); }} onChanged={() => { lastKey.current = ''; setRefresh((x) => x + 1); }} />}
    {wl && <Modal title="Lista de espera" onClose={() => setWl(false)} footer={<><Btn onClick={joinWl}>Anotarme</Btn><Btn ghost onClick={() => setWl(false)}>Cancelar</Btn></>}>{fields(false)}{err && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{err}</p>}</Modal>}
  </div>);
}
