'use client';
import { useEffect, useRef, useState } from 'react';
import { Copy, CreditCard } from 'lucide-react';
import { api, hhmm } from '@/lib/api';
import { addDays, fmtDay, today } from '@/lib/time';
import { Btn, Modal, StatusBadge, Step, Stepper } from '@/lib/ui';

type View = { business: string; slug: string; tz: string; service: string; serviceId: string; startsAt: string; durationMin: number; status: string; canPay: boolean; depositCents?: number | null; canChange: boolean };
const money = (c?: number | null) => (c ? '$' + (c / 100).toLocaleString('es-AR') : '');

/** Ventana con el turno del cliente: estado, link de pago de la seña, cambio de horario y cancelación. */
export function TurnoModal({ token, initialPayUrl, justBooked, sent, onClose, onChanged }: { token: string; initialPayUrl?: string; justBooked?: boolean; sent?: { email?: string; whatsapp?: string }; onClose: () => void; onChanged: () => void }) {
  const [v, setV] = useState<View | null>(null); const [err, setErr] = useState(''); const [mode, setMode] = useState<'info' | 'move' | 'cancel'>('info');
  const [payUrl, setPayUrl] = useState(initialPayUrl ?? ''); const [copied, setCopied] = useState(false); const [date, setDate] = useState(''); const [slots, setSlots] = useState<{ time: string }[]>([]); const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(''); const prev = useRef<string>();
  const load = () => api<View>(`/public/manage/${token}`).then((x) => {
    if (prev.current === 'PENDING' && x.status === 'CONFIRMED') setFlash(x.depositCents ? '¡Recibimos tu pago! Tu turno quedó confirmado.' : '¡El negocio aceptó tu turno!');
    if (prev.current === 'PENDING' && x.status === 'REJECTED') setFlash('El negocio no pudo aceptar tu solicitud.');
    if (prev.current && prev.current !== x.status && ['CANCELLED_BUSINESS'].includes(x.status)) setFlash('El negocio canceló el turno.');
    prev.current = x.status; setV(x);
  }).catch(() => setErr('No encontramos ese turno. Puede que el enlace haya vencido.'));
  useEffect(() => { load(); }, [token]);
  // Actualización automática mientras la ventana está abierta (pausa si la pestaña está oculta o el turno ya terminó).
  useEffect(() => {
    const tickLoad = () => { if (!document.hidden && mode === 'info' && (!prev.current || ['PENDING', 'CONFIRMED'].includes(prev.current))) load(); };
    const i = setInterval(tickLoad, 8000); document.addEventListener('visibilitychange', tickLoad);
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', tickLoad); };
  }, [token, mode]);
  useEffect(() => { if (v?.canPay && !payUrl) api<{ paymentUrl: string }>(`/public/manage/${token}/pay`, { method: 'POST' }).then((r) => setPayUrl(r.paymentUrl)).catch(() => {}); }, [v?.canPay]);
  useEffect(() => { if (mode !== 'move' || !v) return; const d = date || today(v.tz); if (!date) setDate(d); api<{ time: string }[]>(`/public/${v.slug}/slots?serviceId=${v.serviceId}&date=${d}`).then(setSlots).catch((e) => setErr(e.message)); }, [mode, date, v?.serviceId]);
  async function act(path: string, body?: object) { setBusy(true); setErr(''); try { await api(`/public/manage/${token}/${path}`, { method: 'POST', body: body ? JSON.stringify(body) : undefined }); setMode('info'); await load(); onChanged(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } }
  if (!v) return <Modal title="Tu turno" onClose={onClose}><p className="text-sm text-gray-600 dark:text-gray-300" role={err ? 'alert' : undefined}>{err || 'Cargando…'}</p></Modal>;

  const off = ['CANCELLED_CUSTOMER', 'CANCELLED_BUSINESS', 'REJECTED'].includes(v.status); const level = v.status === 'PENDING' ? 1 : v.status === 'CONFIRMED' ? 2 : 3;
  const steps: Step[] = off ? [{ title: 'Solicitud enviada', state: 'done' }, { title: v.status === 'REJECTED' ? 'Solicitud rechazada' : 'Turno cancelado', state: 'current' }]
    : [{ title: 'Solicitud enviada', state: 'done' }, { title: 'Confirmado', sub: v.status === 'PENDING' ? (v.canPay ? 'Se confirma al pagar la seña' : 'Esperando la aprobación del negocio') : undefined, state: level > 1 ? 'done' : 'current' }, { title: 'Turno realizado', state: level > 2 ? 'done' : level === 2 ? 'current' : 'todo' }];
  const day = new Date(v.startsAt).toLocaleDateString('en-CA', { timeZone: v.tz });
  const footer = mode === 'info' ? <>{v.canChange && <><Btn onClick={() => { setMode('move'); setErr(''); }}>Cambiar horario</Btn><Btn tone="red" onClick={() => { setMode('cancel'); setErr(''); }}>Cancelar turno</Btn></>}<Btn ghost onClick={onClose}>Cerrar</Btn></>
    : mode === 'cancel' ? <><Btn tone="red" disabled={busy} onClick={() => act('cancel')}>Sí, cancelar</Btn><Btn ghost onClick={() => setMode('info')}>Volver</Btn></> : <Btn ghost onClick={() => setMode('info')}>Volver</Btn>;
  return (<Modal title={justBooked ? '¡Reserva registrada!' : 'Tu turno'} onClose={onClose} footer={footer}>
    <div className="space-y-1 rounded-lg bg-brand-50 p-3 dark:bg-blue-900/30"><div className="flex items-start justify-between gap-2"><div className="font-semibold text-blue-900 dark:text-blue-100">{v.service}</div><StatusBadge s={v.status} /></div>
      <div className="text-sm capitalize text-blue-900 dark:text-blue-100">{fmtDay(day)} · {hhmm(v.startsAt, v.tz)} hs</div><div className="text-xs text-blue-800/80 dark:text-blue-200/80">{v.business} · {v.durationMin} min</div></div>
    {justBooked && (sent?.email || sent?.whatsapp) && <p role="status" className="rounded-lg bg-green-100 p-3 text-sm text-green-800 dark:bg-green-900/40 dark:text-green-200">Te enviaremos la confirmación a {sent.email && <b>{sent.email}</b>}{sent.email && sent.whatsapp && ' y por WhatsApp a '}{!sent.email && sent.whatsapp && 'tu WhatsApp '}{sent.whatsapp && <b>{sent.whatsapp}</b>}.</p>}
    {flash && <p role="status" className="rounded-lg bg-green-100 p-3 text-sm font-medium text-green-800 dark:bg-green-900/40 dark:text-green-200">{flash}</p>}
    {mode === 'info' && <>
      {v.canPay && <div className="space-y-2 rounded-lg border border-yellow-500 bg-yellow-50 p-3 text-sm text-yellow-900 dark:bg-yellow-900/30 dark:text-yellow-100"><p>Para confirmar tu turno tenés que abonar una seña de <b>{money(v.depositCents)}</b> por Mercado Pago. Mientras no se acredite, el horario queda reservado por tiempo limitado.</p>
        {payUrl ? <><a href={payUrl} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-green-400 via-green-500 to-green-600 px-4 py-2.5 text-sm font-medium text-white shadow-lg hover:bg-gradient-to-br"><CreditCard size={16} />Pagar seña con Mercado Pago</a>
          <div className="flex items-center gap-2 text-xs"><span className="min-w-0 flex-1 truncate opacity-80">{payUrl}</span><button className="inline-flex items-center gap-1 underline" onClick={() => { navigator.clipboard?.writeText(payUrl); setCopied(true); setTimeout(() => setCopied(false), 2000); }}><Copy size={12} />{copied ? 'Copiado' : 'Copiar link'}</button></div></>
          : <p className="text-xs opacity-80">Generando el link de pago…</p>}</div>}
      {!v.canPay && v.status === 'PENDING' && <p className="text-sm text-gray-700 dark:text-gray-300">Todavía no está confirmado: el negocio debe aceptar tu solicitud. Te avisaremos cuando lo haga.</p>}
      {v.status === 'CONFIRMED' && <p className="text-sm text-green-700 dark:text-green-400">¡Tu turno está confirmado! Te esperamos.</p>}
      <Stepper steps={steps} />
      {!v.canChange && ['PENDING', 'CONFIRMED'].includes(v.status) && <p className="text-xs text-gray-500">Faltan menos de 2 horas: para cambios o cancelaciones comunicate con el negocio.</p>}
      <p className="text-xs text-gray-500">Guardá esta dirección: es tu acceso para ver o modificar el turno.</p></>}
    {mode === 'move' && <div className="space-y-3"><p className="text-sm text-gray-700 dark:text-gray-300">Elegí un nuevo día y horario:</p>
      <div className="flex flex-wrap gap-1.5">{Array.from({ length: 14 }, (_, i) => addDays(today(v.tz), i)).map((d) => <button key={d} aria-pressed={date === d} onClick={() => setDate(d)} className={`rounded-lg border px-2 py-1 text-xs ${date === d ? 'border-blue-600 bg-brand text-white' : 'border-gray-200 bg-white text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300'}`}>{fmtDay(d, { weekday: 'short', day: 'numeric' })}</button>)}</div>
      <div className="flex max-h-48 flex-wrap gap-1.5 overflow-auto">{slots.length ? slots.map((s) => <Btn key={s.time} size="sm" disabled={busy} onClick={() => act('reschedule', { startsAt: s.time })}>{hhmm(s.time, v.tz)}</Btn>) : <p className="text-sm text-gray-500">No hay horarios libres ese día.</p>}</div></div>}
    {mode === 'cancel' && <p className="text-sm text-gray-700 dark:text-gray-300">¿Seguro que querés cancelar tu turno? El horario quedará libre para otras personas.</p>}
    {err && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{err}</p>}</Modal>);
}
