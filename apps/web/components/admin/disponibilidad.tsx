'use client';
import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useList } from '@/lib/hooks';
import { toHHMM, toMin, zonedToIso } from '@/lib/time';
import { Btn, Card, Col, DataTable, Field, inputCls, Modal, SectionTitle } from '@/lib/ui';
import { S } from './types';

const DOW = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
type Row = { on: boolean; s: string; e: string };
export function Disponibilidad({ call, org, toast, go }: S) {
  const tz = org.timezone;
  const { data: all, load: loadHours } = useList<any>(call, '/hours'); const { data: blocks, load } = useList<any>(call, '/blocks'); const { data: pros } = useList<any>(call, '/professionals');
  const [scope, setScope] = useState(''); const [custom, setCustom] = useState(false); const [rows, setRows] = useState<Record<number, Row>>({}); const [dirty, setDirty] = useState(false); const [m, setM] = useState<any>(null);
  const general = useMemo(() => all.filter((h) => !h.professionalId), [all]);
  // al cambiar de ámbito (negocio / profesional) se recargan las filas
  useEffect(() => {
    const own = scope ? all.filter((h) => h.professionalId === scope) : general; setCustom(!scope || own.length > 0);
    const src = own.length ? own : general; const r: Record<number, Row> = {};
    for (let d = 0; d < 7; d++) { const x = src.find((y) => y.weekday === d); r[d] = x ? { on: true, s: toHHMM(x.startMin), e: toHHMM(x.endMin) } : { on: false, s: '09:00', e: '19:00' }; }
    setRows(r); setDirty(false);
  }, [scope, all]);
  const set = (d: number, p: Partial<Row>) => { setRows({ ...rows, [d]: { ...rows[d], ...p } }); setDirty(true); };
  const save = async () => {
    const hours = scope && !custom ? [] : (Object.entries(rows) as [string, Row][]).filter(([, v]) => v.on).map(([d, v]) => ({ weekday: +d, startMin: toMin(v.s), endMin: toMin(v.e) }));
    try { await call('/hours', { method: 'PUT', body: JSON.stringify({ hours, professionalId: scope || undefined }) }); toast('Horarios guardados'); setDirty(false); loadHours(); } catch (e: any) { toast(e.message, false); }
  };
  const saveBlock = async () => { try { await call('/blocks', { method: 'POST', body: JSON.stringify({ startsAt: zonedToIso(m.s, tz), endsAt: zonedToIso(m.e, tz), reason: m.reason || undefined, professionalId: m.pro || undefined }) }); toast('Bloqueo creado'); setM(null); load(); } catch (e: any) { toast(e.message, false); } };
  const fmt = (iso: string) => new Date(iso).toLocaleString('es-AR', { timeZone: tz, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const sel = pros.find((p) => p.id === scope);
  const cols: Col<any>[] = [
    { key: 'd', label: 'Desde', render: (b) => fmt(b.startsAt) }, { key: 'h', label: 'Hasta', render: (b) => fmt(b.endsAt) },
    { key: 'p', label: 'Aplica a', render: (b) => pros.find((p: any) => p.id === b.professionalId)?.name ?? 'Todo el negocio' }, { key: 'r', label: 'Motivo', render: (b) => b.reason ?? '—' },
    { key: 'a', label: '', align: 'right', render: (b) => <button className="text-red-600 hover:underline dark:text-red-400" onClick={async () => { await call(`/blocks/${b.id}`, { method: 'DELETE' }); load(); }}>Quitar</button> }];
  const noHours = !general.length && !all.length;
  return (<div className="mx-auto max-w-4xl space-y-6"><SectionTitle sub={`Hora del negocio: ${tz}`}>Horarios y bloqueos</SectionTitle>
    {noHours && <p role="alert" className="rounded-lg bg-yellow-50 p-3 text-sm text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-200">Todavía no hay horarios cargados: tus clientes no verán servicios para reservar hasta que los configures.</p>}
    <Card className="space-y-4"><div className="flex flex-wrap items-end justify-between gap-3">
      <Field label="Horario de" className="min-w-[14rem]"><select className={inputCls} value={scope} onChange={(e) => setScope(e.target.value)}><option value="">Todo el negocio (horario general)</option>{pros.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <Btn disabled={!dirty} onClick={save}>Guardar horarios</Btn></div>
      {scope && <label className="flex items-center gap-2 text-sm text-gray-900 dark:text-white"><input type="checkbox" checked={custom} onChange={(e) => { setCustom(e.target.checked); setDirty(true); }} />{sel?.name} tiene horario propio</label>}
      {scope && !custom && <p className="text-sm text-gray-500">{sel?.name} usa el horario general del negocio. Activá "horario propio" para definir días y horas distintos.</p>}
      <div className={`grid gap-2 md:grid-cols-2 ${scope && !custom ? 'pointer-events-none opacity-50' : ''}`}>{[1, 2, 3, 4, 5, 6, 0].map((d) => rows[d] && (<div key={d} className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700"><label className="flex w-28 shrink-0 items-center gap-2 text-sm font-medium text-gray-900 dark:text-white"><input type="checkbox" checked={rows[d].on} onChange={(e) => set(d, { on: e.target.checked })} />{DOW[d]}</label>
        <input type="time" aria-label={`${DOW[d]} desde`} disabled={!rows[d].on} className={inputCls + ' !w-auto min-w-0 flex-1'} value={rows[d].s} onChange={(e) => set(d, { s: e.target.value })} /><span className="text-gray-500">a</span><input type="time" aria-label={`${DOW[d]} hasta`} disabled={!rows[d].on} className={inputCls + ' !w-auto min-w-0 flex-1'} value={rows[d].e} onChange={(e) => set(d, { e: e.target.value })} /></div>))}</div>
      <p className="text-xs text-gray-500">Un tramo por día. Para pausas (almuerzo) o feriados usá bloqueos. Qué servicios ofrece cada persona se edita en <button className="text-blue-600 underline dark:text-blue-400" onClick={() => go('servicios')}>Servicios y equipo</button>.</p></Card>
    <div className="space-y-3"><div className="flex items-center justify-between"><h3 className="font-semibold text-gray-900 dark:text-white">Bloqueos, feriados y vacaciones</h3><Btn onClick={() => setM({ s: '', e: '', reason: '', pro: '' })}><Plus size={16} />Nuevo bloqueo</Btn></div>
      <DataTable cols={cols} rows={blocks} empty="No hay bloqueos próximos." /></div>
    {m && <Modal title="Nuevo bloqueo" onClose={() => setM(null)} footer={<><Btn disabled={!m.s || !m.e} onClick={saveBlock}><Plus size={16} />Bloquear</Btn><Btn ghost onClick={() => setM(null)}>Cancelar</Btn></>}>
      <div className="grid grid-cols-2 gap-4"><Field label="Desde"><input type="datetime-local" className={inputCls} value={m.s} onChange={(e) => setM({ ...m, s: e.target.value })} /></Field><Field label="Hasta"><input type="datetime-local" className={inputCls} value={m.e} onChange={(e) => setM({ ...m, e: e.target.value })} /></Field></div>
      <Field label="Aplica a"><select className={inputCls} value={m.pro} onChange={(e) => setM({ ...m, pro: e.target.value })}><option value="">Todo el negocio</option>{pros.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <Field label="Motivo (opcional)"><input className={inputCls} maxLength={120} value={m.reason} onChange={(e) => setM({ ...m, reason: e.target.value })} /></Field></Modal>}
  </div>);
}
