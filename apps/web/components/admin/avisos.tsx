'use client';
import { useState } from 'react';
import { Btn, Card } from '@/lib/ui';
import { S } from './types';

type Mode = 'email' | 'wa' | 'both' | 'none';
/** El propietario elige por qué canal se avisa a sus clientes: correo, WhatsApp, ambos o ninguno. */
export function Avisos({ org, call, toast, reloadOrg }: S) {
  const [mode, setMode] = useState<Mode>(org.notifyEmail && org.notifyWhatsapp ? 'both' : org.notifyEmail ? 'email' : org.notifyWhatsapp ? 'wa' : 'none');
  const [busy, setBusy] = useState(''); const waOk = !!org.features?.whatsapp;
  const opts: { k: Mode; label: string; desc: string; needsWa?: boolean }[] = [
    { k: 'email', label: 'Solo correo', desc: 'Llega a la casilla que el cliente escribe al reservar.' },
    { k: 'wa', label: 'Solo WhatsApp', desc: 'Llega al número del cliente, solo si acepta recibirlo.', needsWa: true },
    { k: 'both', label: 'Correo y WhatsApp', desc: 'Se envían los dos avisos.', needsWa: true },
    { k: 'none', label: 'No enviar avisos automáticos', desc: 'El cliente solo ve su turno en el enlace; vos podés escribirle desde la agenda.' }];
  const save = async () => { setBusy('save'); try { await call('/settings', { method: 'PATCH', body: JSON.stringify({ notifyEmail: mode === 'email' || mode === 'both', notifyWhatsapp: mode === 'wa' || mode === 'both' }) }); toast('Avisos guardados'); reloadOrg(); } catch (e: any) { toast(e.message, false); } finally { setBusy(''); } };
  const test = async (channel: 'EMAIL' | 'WHATSAPP') => { setBusy(channel); try { const r: any = await call('/notifications/test', { method: 'POST', body: JSON.stringify({ channel }) }); toast(`Prueba enviada a ${r.to}`); } catch (e: any) { toast(e.message, false); } finally { setBusy(''); } };
  const dirty = mode !== (org.notifyEmail && org.notifyWhatsapp ? 'both' : org.notifyEmail ? 'email' : org.notifyWhatsapp ? 'wa' : 'none');
  return (<Card className="space-y-4"><div><h3 className="font-semibold text-gray-900 dark:text-white">Avisos a los clientes</h3><p className="text-xs text-gray-500">Elegí cómo se avisa al reservar y cuando cambia el turno. Podés cambiarlo cuando quieras.</p></div>
    <fieldset className="space-y-2"><legend className="sr-only">Canal de avisos</legend>{opts.map((o) => { const off = !!o.needsWa && !waOk; return (<label key={o.k} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${mode === o.k ? 'border-blue-600 bg-brand-50 dark:bg-blue-900/30' : 'border-gray-200 dark:border-gray-700'} ${off ? 'cursor-not-allowed opacity-50' : ''}`}>
      <input type="radio" name="avisos" className="mt-1" disabled={off} checked={mode === o.k} onChange={() => setMode(o.k)} /><span><span className="block text-sm font-medium text-gray-900 dark:text-white">{o.label}{off && ' (plan PRO)'}</span><span className="block text-xs text-gray-500 dark:text-gray-400">{o.desc}</span></span></label>); })}</fieldset>
    <ul className="space-y-1 text-xs text-gray-600 dark:text-gray-300"><li>Correo del servidor: <b className={org.channels?.email ? 'text-green-600 dark:text-green-400' : 'text-yellow-700 dark:text-yellow-400'}>{org.channels?.email ? 'configurado' : 'sin configurar (el administrador debe completar SMTP en el servidor)'}</b></li>
      <li>WhatsApp del servidor: <b className={org.channels?.whatsapp ? 'text-green-600 dark:text-green-400' : 'text-yellow-700 dark:text-yellow-400'}>{org.channels?.whatsapp ? 'configurado' : 'sin configurar (requiere WhatsApp Business y plantilla aprobada)'}</b></li></ul>
    <div className="rounded-lg bg-gray-50 p-3 text-xs text-gray-600 dark:bg-gray-900/50 dark:text-gray-300"><b>Cuándo se envían:</b> al reservar (solicitud recibida o confirmación), cuando aceptás, rechazás, cancelás o reprogramás, y recordatorios 24 h y 2 h antes. Por WhatsApp solo se avisa a quienes marcaron "Quiero recibir avisos por WhatsApp" al reservar; por correo, a quienes escribieron su correo.</div>
    <div className="flex flex-wrap gap-2"><Btn disabled={!dirty || busy === 'save'} onClick={save}>Guardar avisos</Btn><Btn ghost disabled={!!busy} onClick={() => test('EMAIL')}>{busy === 'EMAIL' ? 'Enviando…' : 'Probar correo'}</Btn>{waOk && <Btn ghost disabled={!!busy} onClick={() => test('WHATSAPP')}>{busy === 'WHATSAPP' ? 'Enviando…' : 'Probar WhatsApp'}</Btn>}</div>
    <p className="text-[11px] text-gray-500">La prueba de correo llega a tu correo de acceso; la de WhatsApp, al número del negocio cargado en Perfil público.</p></Card>);
}
