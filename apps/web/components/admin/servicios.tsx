'use client';
import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useList } from '@/lib/hooks';
import { Btn, Card, Col, DataTable, Field, inputCls, Modal, SectionTitle } from '@/lib/ui';
import { mediaUrl } from '@/lib/api';
import { ImagePicker } from './perfil';
import { S } from './types';

const money = (c?: number | null) => (c ? '$' + (c / 100).toLocaleString('es-AR') : '—');
export function Servicios({ call, org, go, params, toast, reloadOrg }: S) {
  const [tab, setTab] = useState<'servicios' | 'equipo'>('servicios');
  const { data: svcAll, load: loadS, loading } = useList<any>(call, '/services'); const { data: pros, load: loadP } = useList<any>(call, '/professionals');
  const { data: hours } = useList<any>(call, '/hours');
  const svcs = svcAll.filter((s) => s.active);
  /** Un servicio solo lo ven los clientes si lo ofrece algún profesional con horarios. */
  const problem = (s: any): { why: string; fix: () => void; label: string } | null => {
    const offer = pros.filter((p) => !p.services.length || p.services.some((x: any) => x.serviceId === s.id));
    if (!offer.length) return { why: 'Ningún profesional lo ofrece', label: 'Asignar', fix: () => setTab('equipo') };
    const ok = offer.some((p) => hours.some((h) => !h.professionalId) || hours.some((h) => h.professionalId === p.id));
    return ok ? null : { why: 'Falta cargar horarios', label: 'Cargar horarios', fix: () => go('disponibilidad') };
  };
  const lim = org.limits, use = org.usage;
  const [m, setM] = useState<any>(null);   // modal de servicio
  const [pm, setPm] = useState<any>(null); // modal de profesional
  useEffect(() => { if (params?.edit && !loading) { const s = svcs.find((x) => x.id === params.edit); if (s) openS(s); } }, [params, loading]);
  const openS = (s?: any) => { setTab('servicios'); setM(s ? { id: s.id, name: s.name, durationMin: s.durationMin, price: s.priceCents ? s.priceCents / 100 : '', deposit: s.depositCents ? s.depositCents / 100 : '' } : { name: '', durationMin: 30, price: '', deposit: '' }); };
  const saveS = async () => {
    const body = { name: m.name, durationMin: +m.durationMin, priceCents: m.price !== '' ? Math.round(+m.price * 100) : 0, depositCents: m.deposit !== '' ? Math.round(+m.deposit * 100) : 0 };
    try { await call(m.id ? `/services/${m.id}` : '/services', { method: m.id ? 'PATCH' : 'POST', body: JSON.stringify(body) }); toast('Servicio guardado'); setM(null); loadS(); reloadOrg(); } catch (e: any) { toast(e.message, false); }
  };
  const savePro = async () => { try { await call(pm.id ? `/professionals/${pm.id}` : '/professionals', { method: pm.id ? 'PATCH' : 'POST', body: JSON.stringify({ name: pm.name, serviceIds: pm.serviceIds, photoUrl: pm.photoUrl ?? '' }) }); toast('Profesional guardado'); setPm(null); loadP(); reloadOrg(); } catch (e: any) { toast(e.message, false); } };
  const who = (s: any) => { const n = pros.filter((p) => !p.services.length || p.services.some((x: any) => x.serviceId === s.id)).map((p) => p.name); return n.length ? n.join(', ') : '—'; };
  const sCols: Col<any>[] = [
    { key: 'n', label: 'Servicio', render: (s) => <span className="text-gray-900 dark:text-white">{s.name}</span> }, { key: 'd', label: 'Duración', render: (s) => `${s.durationMin} min` },
    { key: 'p', label: 'Precio', align: 'right', render: (s) => money(s.priceCents) }, { key: 'x', label: 'Seña', align: 'right', render: (s) => money(s.depositCents) },
    { key: 'q', label: 'Lo atiende', render: who },
    { key: 'v', label: 'Visible para clientes', render: (s) => { const p = problem(s); return p ? <span className="text-xs"><span className="rounded border border-yellow-500 px-1.5 py-0.5 text-yellow-700 dark:text-yellow-400">No visible</span> {p.why}. <button className="text-blue-600 underline dark:text-blue-400" onClick={p.fix}>{p.label}</button></span> : <span className="rounded border border-green-600 px-1.5 py-0.5 text-xs text-green-700 dark:text-green-400">Visible</span>; } },
    { key: 'a', label: '', align: 'right', render: (s) => <span className="whitespace-nowrap"><button className="text-blue-600 hover:underline dark:text-blue-400" onClick={() => openS(s)}>Editar</button> · <button className="text-red-600 hover:underline dark:text-red-400" onClick={async () => { if (confirm(`¿Quitar "${s.name}"?`)) { await call(`/services/${s.id}`, { method: 'DELETE' }); loadS(); } }}>Quitar</button></span> }];
  const pCols: Col<any>[] = [
    { key: 'n', label: 'Profesional', render: (p) => <span className="flex items-center gap-2 text-gray-900 dark:text-white">{p.photoUrl ? <img src={mediaUrl(p.photoUrl)} alt="" className="h-8 w-8 rounded-full object-cover" /> : <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700 dark:bg-blue-900/50 dark:text-blue-200">{p.name.slice(0, 1).toUpperCase()}</span>}{p.name}</span> },
    { key: 's', label: 'Servicios que ofrece', render: (p) => (p.services.length ? svcs.filter((s) => p.services.some((x: any) => x.serviceId === s.id)).map((s) => s.name).join(', ') : 'Todos') },
    { key: 'h', label: 'Horarios', render: (p) => <button className="text-blue-600 hover:underline dark:text-blue-400" onClick={() => go('disponibilidad')}>{hours.some((h) => h.professionalId === p.id) ? 'Horario propio' : 'Horario general'}</button> },
    { key: 'a', label: '', align: 'right', render: (p) => <span className="whitespace-nowrap"><button className="text-blue-600 hover:underline dark:text-blue-400" onClick={() => setPm({ id: p.id, name: p.name, photoUrl: p.photoUrl ?? '', serviceIds: p.services.map((x: any) => x.serviceId) })}>Editar</button> · <button className="text-red-600 hover:underline dark:text-red-400" onClick={async () => { if (confirm(`¿Quitar a ${p.name}?`)) { try { await call(`/professionals/${p.id}`, { method: 'DELETE' }); loadP(); } catch (e: any) { toast(e.message, false); } } }}>Quitar</button></span> }];
  return (<div className="space-y-4"><SectionTitle sub={lim ? `Plan ${org.plan}: servicios ${use.services}/${lim.services} · profesionales ${use.pros}/${lim.pros}` : 'Qué se ofrece y quién lo atiende'}>Servicios y equipo</SectionTitle>
    <div className="flex flex-wrap items-center justify-between gap-2"><div className="inline-flex rounded-lg border border-gray-300 dark:border-gray-600" role="group">{(['servicios', 'equipo'] as const).map((t) => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)} className={`px-4 py-2 text-sm capitalize first:rounded-l-lg last:rounded-r-lg ${tab === t ? 'bg-brand text-white' : 'bg-white text-gray-700 dark:bg-gray-800 dark:text-gray-300'}`}>{t} ({t === 'servicios' ? svcs.length : pros.length})</button>)}</div>
      {tab === 'servicios' ? <Btn onClick={() => openS()}><Plus size={16} />Nuevo servicio</Btn> : <Btn onClick={() => setPm({ name: '', serviceIds: [], photoUrl: '' })}><Plus size={16} />Nuevo profesional</Btn>}</div>
    {tab === 'servicios' ? <DataTable cols={sCols} rows={svcs} empty="Todavía no cargaste servicios: tus clientes no podrán reservar." /> : <><DataTable cols={pCols} rows={pros} /><p className="text-xs text-gray-500">Cada profesional puede ofrecer varios servicios, y un servicio puede ser ofrecido por varios profesionales. Sin servicios marcados, atiende todos. Su horario propio se define en <button className="text-blue-600 underline dark:text-blue-400" onClick={() => go('disponibilidad')}>Horarios</button>.</p></>}
    {m && <Modal title={m.id ? 'Editar servicio' : 'Nuevo servicio'} onClose={() => setM(null)} footer={<><Btn disabled={!m.name || !+m.durationMin} onClick={saveS}><Plus size={16} />{m.id ? 'Guardar cambios' : 'Agregar servicio'}</Btn><Btn ghost onClick={() => setM(null)}>Cancelar</Btn></>}>
      <Field label="Nombre"><input className={inputCls} maxLength={80} placeholder="Ej: Corte de pelo" value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-4"><Field label="Precio ($)"><input type="number" className={inputCls} placeholder="2999" value={m.price} onChange={(e) => setM({ ...m, price: e.target.value })} /></Field><Field label="Duración (min)"><input type="number" min={5} step={5} className={inputCls} value={m.durationMin} onChange={(e) => setM({ ...m, durationMin: e.target.value })} /></Field></div>
      <Field label="Seña a cobrar ($, opcional)"><input type="number" className={inputCls} value={m.deposit} onChange={(e) => setM({ ...m, deposit: e.target.value })} /></Field>
      {m.deposit !== '' && <p className="text-xs text-gray-500">La seña requiere Mercado Pago conectado en <button className="text-blue-600 underline dark:text-blue-400" onClick={() => go('ajustes')}>Ajustes</button>.</p>}</Modal>}
    {pm && <Modal title={pm.id ? 'Editar profesional' : 'Nuevo profesional'} onClose={() => setPm(null)} footer={<><Btn disabled={!pm.name} onClick={savePro}><Plus size={16} />Guardar</Btn><Btn ghost onClick={() => setPm(null)}>Cancelar</Btn></>}>
      <Field label="Nombre"><input className={inputCls} value={pm.name} onChange={(e) => setPm({ ...pm, name: e.target.value })} /></Field>
      <div className="flex items-center gap-4">{pm.photoUrl ? <img src={mediaUrl(pm.photoUrl)} alt="Foto" className="h-16 w-16 rounded-full object-cover" /> : <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gray-100 text-xs text-gray-500 dark:bg-gray-700">Sin foto</div>}
        <div className="space-y-1"><ImagePicker orgId={org.id} label={pm.photoUrl ? 'Cambiar foto' : 'Subir foto'} onUrl={(u) => setPm({ ...pm, photoUrl: u })} />{pm.photoUrl && <button className="text-xs text-red-600 hover:underline dark:text-red-400" onClick={() => setPm({ ...pm, photoUrl: '' })}>Quitar</button>}</div></div>
      <fieldset><legend className="mb-2 text-sm font-medium text-gray-900 dark:text-white">Servicios que ofrece</legend>{svcs.map((s) => <label key={s.id} className="flex items-center gap-2 py-1 text-sm text-gray-700 dark:text-gray-300"><input type="checkbox" checked={pm.serviceIds.includes(s.id)} onChange={(e) => setPm({ ...pm, serviceIds: e.target.checked ? [...pm.serviceIds, s.id] : pm.serviceIds.filter((x: string) => x !== s.id) })} />{s.name}</label>)}</fieldset></Modal>}
  </div>);
}
