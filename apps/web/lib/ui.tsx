'use client';
import { ButtonHTMLAttributes, ReactNode, useEffect, useRef, useState } from 'react';
import { Bell, Check, ChevronDown, Filter, Moon, Sun, X } from 'lucide-react';

export const cx = (...a: (string | false | undefined | null)[]) => a.filter(Boolean).join(' ');

/* ---- Botones con degradé monocromático (Tailwind/Flowbite) ---- */
const TONES = {
  blue: 'from-blue-500 via-blue-600 to-blue-700 focus:ring-blue-300 dark:focus:ring-blue-800 shadow-blue-500/50 dark:shadow-blue-800/80',
  green: 'from-green-400 via-green-500 to-green-600 focus:ring-green-300 dark:focus:ring-green-800 shadow-green-500/50 dark:shadow-green-800/80',
  red: 'from-red-400 via-red-500 to-red-600 focus:ring-red-300 dark:focus:ring-red-800 shadow-red-500/50 dark:shadow-red-800/80',
  teal: 'from-teal-400 via-teal-500 to-teal-600 focus:ring-teal-300 dark:focus:ring-teal-800 shadow-teal-500/50 dark:shadow-teal-800/80',
  purple: 'from-purple-500 via-purple-600 to-purple-700 focus:ring-purple-300 dark:focus:ring-purple-800 shadow-purple-500/50 dark:shadow-purple-800/80',
  pink: 'from-pink-400 via-pink-500 to-pink-600 focus:ring-pink-300 dark:focus:ring-pink-800 shadow-pink-500/50 dark:shadow-pink-800/80',
};
export function Btn({ tone = 'blue', ghost, size = 'md', className, ...p }: { tone?: keyof typeof TONES; ghost?: boolean; size?: 'sm' | 'md' } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const base = cx('inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition focus:outline-none focus:ring-4 disabled:cursor-not-allowed disabled:opacity-50', size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2.5 text-sm');
  const look = ghost
    ? 'border border-gray-300 bg-white text-gray-900 hover:bg-gray-100 focus:ring-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700 dark:focus:ring-gray-700'
    : `bg-gradient-to-r text-white shadow-lg hover:bg-gradient-to-br ${TONES[tone]}`;
  return <button type="button" className={cx(base, look, className)} {...p} />;
}
export const inputCls = 'block w-full rounded-lg border border-gray-300 bg-gray-50 p-2.5 text-sm text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-700 dark:text-white dark:placeholder-gray-400';
export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <label className={cx('block text-sm font-medium text-gray-900 dark:text-white', className)}><span className="mb-1.5 block">{label}</span>{children}</label>;
}
export const Card = ({ children, className }: { children: ReactNode; className?: string }) =>
  <div className={cx('rounded-lg border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800', className)}>{children}</div>;

/* ---- Estado: etiqueta con borde, como en el listado de productos ---- */
export const STATUS_LABEL: Record<string, string> = { PENDING: 'Pendiente', CONFIRMED: 'Confirmado', REJECTED: 'Rechazado', CANCELLED_CUSTOMER: 'Cancelado (cliente)', CANCELLED_BUSINESS: 'Cancelado (negocio)', COMPLETED: 'Completado', NO_SHOW: 'Ausente' };
const STATUS_CLS: Record<string, string> = {
  PENDING: 'border-yellow-500 text-yellow-700 dark:text-yellow-400', CONFIRMED: 'border-green-600 text-green-700 dark:text-green-400', COMPLETED: 'border-blue-600 text-blue-700 dark:text-blue-400',
  REJECTED: 'border-red-600 text-red-700 dark:text-red-400', CANCELLED_CUSTOMER: 'border-gray-400 text-gray-600 dark:text-gray-400', CANCELLED_BUSINESS: 'border-gray-400 text-gray-600 dark:text-gray-400', NO_SHOW: 'border-red-600 text-red-700 dark:text-red-400' };
export const StatusBadge = ({ s }: { s: string }) => <span className={cx('inline-block whitespace-nowrap rounded border px-2 py-0.5 text-xs', STATUS_CLS[s])}>{STATUS_LABEL[s] ?? s}</span>;

/* ---- Tabla con columnas alternadas ---- */
export type Col<T> = { key: string; label: string; align?: 'right'; render: (r: T) => ReactNode };
export function DataTable<T extends { id: string }>({ cols, rows, selected, onSelect, empty = 'Sin resultados.' }: { cols: Col<T>[]; rows: T[]; selected?: string | null; onSelect?: (r: T) => void; empty?: string }) {
  return (<div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700"><table className="w-full text-left text-sm text-gray-700 dark:text-gray-300">
    <thead className="bg-brand-50 text-gray-600 dark:bg-gray-800 dark:text-gray-300"><tr>{cols.map((c) => <th key={c.key} scope="col" className={cx('px-3 py-3 font-normal', c.align === 'right' && 'text-right')}>{c.label}</th>)}</tr></thead>
    <tbody>{rows.map((r) => (<tr key={r.id} onClick={() => onSelect?.(r)} className={cx('border-t border-gray-200 dark:border-gray-700', onSelect && 'cursor-pointer hover:bg-brand-50/60 dark:hover:bg-gray-800/60')}>
      {cols.map((c, i) => <td key={c.key} className={cx('px-3 py-3', i % 2 === 1 && 'bg-gray-50 dark:bg-gray-900/50', selected === r.id && '!bg-blue-50 dark:!bg-blue-900/30', c.align === 'right' && 'text-right')}>{c.render(r)}</td>)}</tr>))}
      {!rows.length && <tr><td colSpan={cols.length} className="px-3 py-8 text-center text-gray-500">{empty}</td></tr>}</tbody></table></div>);
}

/* ---- Modal de alta/edición ---- */
export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  return (<div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/70 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
    <div role="dialog" aria-modal="true" aria-label={title} className="max-h-[90vh] w-full max-w-md overflow-auto rounded-lg border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
      <div className="flex items-center justify-between border-b border-gray-200 p-4 dark:border-gray-700"><h3 className="text-lg font-semibold text-gray-900 dark:text-white">{title}</h3>
        <button aria-label="Cerrar" onClick={onClose} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-200 hover:text-gray-900 dark:hover:bg-gray-600 dark:hover:text-white"><X size={18} /></button></div>
      <div className="space-y-4 p-4">{children}</div>
      {footer && <div className="flex items-center gap-3 border-t border-gray-200 p-4 dark:border-gray-700">{footer}</div>}</div></div>);
}

/* ---- Filtro desplegable ("Filtrar por") ---- */
export function FilterMenu({ label, options, value, onChange }: { label: string; options: { value: string; label: string }[]; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false); const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false); addEventListener('mousedown', h); return () => removeEventListener('mousedown', h); }, []);
  const cur = options.find((o) => o.value === value);
  return (<div ref={ref} className="relative"><Btn ghost onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open}><Filter size={15} />{cur && value ? cur.label : label}<ChevronDown size={15} /></Btn>
    {open && <ul role="menu" className="absolute right-0 z-30 mt-2 w-52 rounded-lg border border-gray-200 bg-white p-1 shadow-lg dark:border-gray-700 dark:bg-gray-800">
      {options.map((o) => <li key={o.value} role="none"><button role="menuitem" onClick={() => { onChange(o.value); setOpen(false); }} className={cx('block w-full rounded px-3 py-2 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-700', o.value === value && 'font-semibold text-blue-600 dark:text-blue-400')}>{o.label}</button></li>)}</ul>}</div>);
}

/* ---- Botón con insignia de notificaciones ---- */
export function NotifButton({ count, onClick, label }: { count: number; onClick: () => void; label: string }) {
  return (<button onClick={onClick} className="relative inline-flex items-center rounded-lg bg-brand px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-700 focus:outline-none focus:ring-4 focus:ring-blue-300 dark:focus:ring-blue-800">
    <Bell size={16} className="mr-1.5" />{label}{count > 0 && <span className="absolute -end-2 -top-2 inline-flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-red-600 text-xs font-bold text-white dark:border-gray-900"><span className="sr-only">Pendientes: </span>{count}</span>}</button>);
}

/* ---- Timeline / stepper vertical ---- */
export type Step = { title: string; sub?: string; state: 'done' | 'current' | 'todo' };
export function Stepper({ steps, onPick }: { steps: Step[]; onPick?: (i: number) => void }) {
  return (<ol>{steps.map((s, i) => { const click = !!onPick && s.state === 'done'; return (<li key={i} className="relative flex gap-3 pb-6 last:pb-0">
    {i < steps.length - 1 && <span aria-hidden className="absolute left-4 top-9 h-[calc(100%-2rem)] w-px bg-gray-300 dark:bg-gray-700" />}
    <span className={cx('z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold', s.state === 'done' && 'bg-green-100 text-green-600 dark:bg-green-900/50 dark:text-green-400', s.state === 'current' && 'bg-brand text-white', s.state === 'todo' && 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400')}>{s.state === 'done' ? <Check size={16} /> : i + 1}</span>
    <button disabled={!click} onClick={() => onPick?.(i)} aria-current={s.state === 'current' ? 'step' : undefined} title={click ? 'Volver a este paso para cambiarlo' : undefined} className={cx('min-w-0 flex-1 text-left', click ? 'cursor-pointer hover:underline' : 'cursor-default')}>
      <div className={cx('text-sm font-medium', s.state === 'todo' ? 'text-gray-500 dark:text-gray-400' : 'text-gray-900 dark:text-white')}>{s.title}</div>
      {s.sub && <div className="line-clamp-2 break-all text-xs text-gray-500 dark:text-gray-400">{s.sub}</div>}</button></li>); })}</ol>);
}

export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.classList.contains('dark')), []);
  return (<button aria-label={dark ? 'Modo claro' : 'Modo oscuro'} onClick={() => { const d = !dark; setDark(d); document.documentElement.classList.toggle('dark', d); try { localStorage.setItem('theme', d ? 'dark' : 'light'); } catch {} }}
    className="rounded-lg border border-gray-300 p-2.5 text-gray-600 hover:bg-gray-100 focus:outline-none focus:ring-4 focus:ring-gray-200 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700 dark:focus:ring-gray-700">{dark ? <Sun size={16} /> : <Moon size={16} />}</button>);
}

/* ---- Disposición: menú a la izquierda · contenido al centro · opciones a la derecha ---- */
export type MenuItem = { key: string; label: string; icon: ReactNode };
export function Shell({ title, actions, menu, active, onNav, children, right, left, narrow }: { narrow?: boolean; title: string; actions?: ReactNode; menu?: MenuItem[]; active?: string; onNav?: (k: string) => void; children: ReactNode; right?: ReactNode; left?: ReactNode }) {
  const W = narrow ? 'max-w-5xl' : 'max-w-[1500px]';
  return (<div className="min-h-screen bg-gray-50 text-gray-900 dark:bg-gray-900 dark:text-gray-100">
    <header className={`mx-auto flex ${W} flex-wrap items-center justify-between gap-3 px-4 pt-6`}><h1 className="text-3xl font-light tracking-tight">{title}</h1><div className="flex items-center gap-3">{actions}<ThemeToggle /></div></header>
    <div className={`mx-auto flex ${W} flex-col gap-4 p-4 md:flex-row`}>
      {menu && <nav aria-label="Secciones" className="flex shrink-0 gap-1 overflow-x-auto rounded-lg bg-brand-50 p-1 md:w-24 md:flex-col md:self-start dark:bg-gray-800">
        {menu.map((m) => <button key={m.key} onClick={() => onNav?.(m.key)} aria-current={active === m.key ? 'page' : undefined}
          className={cx('flex min-w-[4.5rem] flex-col items-center gap-1 rounded-md px-2 py-3 text-xs', active === m.key ? 'bg-white font-semibold text-blue-700 shadow dark:bg-gray-700 dark:text-blue-300' : 'text-gray-700 hover:bg-white/70 dark:text-gray-300 dark:hover:bg-gray-700/60')}>{m.icon}{m.label}</button>)}</nav>}
      {left && <aside className="shrink-0 md:w-64">{left}</aside>}
      <main className="min-w-0 flex-1">{children}</main>
      {right && <aside className="w-full shrink-0 lg:w-80">{right}</aside>}</div></div>);
}

/** Centro + panel de opciones a la derecha (agenda, clientes, resumen). En pantallas chicas el panel pasa abajo. */
export function Split({ children, right }: { children: ReactNode; right: ReactNode }) {
  return <div className="flex flex-col gap-4 lg:flex-row"><div className="min-w-0 flex-1 space-y-4">{children}</div><aside className="w-full shrink-0 space-y-4 lg:w-80">{right}</aside></div>;
}
export const SectionTitle = ({ children, sub }: { children: ReactNode; sub?: string }) =>
  <div className="mb-1"><h2 className="text-xl font-semibold text-gray-900 dark:text-white">{children}</h2>{sub && <p className="text-sm text-gray-500 dark:text-gray-400">{sub}</p>}</div>;

/* ---- Agenda tipo calendario: columnas (profesionales o días) × horas ---- */
export type GridItem = { id: string; col: string; start: number; end: number; title: string; sub?: string; tone: 'green' | 'yellow' | 'blue' | 'pink' | 'gray' };
export type GridCol = { id: string; label: string; sub?: string; avatar?: string; today?: boolean; off?: { start: number; end: number; label?: string }[] };
const TONE_CLS: Record<GridItem['tone'], string> = {
  green: 'border-green-500 bg-green-100 text-green-900 dark:bg-green-900/40 dark:text-green-100', yellow: 'border-yellow-500 bg-yellow-100 text-yellow-900 dark:bg-yellow-900/40 dark:text-yellow-100',
  blue: 'border-blue-500 bg-blue-100 text-blue-900 dark:bg-blue-900/40 dark:text-blue-100', pink: 'border-pink-500 bg-pink-100 text-pink-900 dark:bg-pink-900/40 dark:text-pink-100', gray: 'border-gray-400 bg-gray-100 text-gray-700 dark:bg-gray-700/60 dark:text-gray-200' };
function layoutLanes(items: GridItem[]) {
  const out: Record<string, { lane: number; n: number }> = {}; let cluster: GridItem[] = [], ends: number[] = [], clusterEnd = -1;
  const flush = () => { cluster.forEach((c) => (out[c.id].n = Math.max(1, ends.length))); cluster = []; ends = []; clusterEnd = -1; };
  for (const it of [...items].sort((a, b) => a.start - b.start || a.end - b.end)) {
    if (cluster.length && it.start >= clusterEnd) flush();
    let l = ends.findIndex((e) => e <= it.start); if (l < 0) { l = ends.length; ends.push(it.end); } else ends[l] = it.end;
    out[it.id] = { lane: l, n: 1 }; cluster.push(it); clusterEnd = Math.max(clusterEnd, it.end);
  }
  flush(); return out;
}
const hhmm2 = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export function TimeGrid({ cols, items, from, to, selected, onSelect, nowMin, ppm = 1.2 }: { cols: GridCol[]; items: GridItem[]; from: number; to: number; selected?: string | null; onSelect?: (id: string) => void; nowMin?: number | null; ppm?: number }) {
  const height = (to - from) * ppm; const hours = Array.from({ length: Math.ceil((to - from) / 60) }, (_, i) => from + i * 60);
  return (<div className="max-h-[72vh] overflow-auto rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
    <div className="grid min-w-max" style={{ gridTemplateColumns: `3.5rem repeat(${cols.length}, minmax(9.5rem, 1fr))` }}>
      <div className="sticky top-0 z-20 border-b border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800" />
      {cols.map((c) => <div key={c.id} className="sticky top-0 z-20 flex flex-col items-center gap-0.5 border-b border-l border-gray-200 bg-white px-2 py-2 text-center dark:border-gray-700 dark:bg-gray-800">
        <span className={cx('flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold', c.today ? 'bg-brand text-white' : 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-200')}>{c.avatar ?? c.label.slice(0, 1).toUpperCase()}</span>
        <span className="max-w-full truncate text-xs font-medium text-gray-900 dark:text-white">{c.label}</span>{c.sub && <span className="text-[11px] text-gray-500">{c.sub}</span>}</div>)}
      <div className="relative" style={{ height }}>{hours.map((m) => <span key={m} className="absolute right-1.5 text-[11px] leading-none text-gray-500" style={{ top: (m - from) * ppm + 3 }}>{hhmm2(m)}</span>)}</div>
      {cols.map((c) => { const mine = items.filter((i) => i.col === c.id); const lanes = layoutLanes(mine); return (<div key={c.id} className="relative border-l border-gray-200 dark:border-gray-700" style={{ height }}>
        {hours.map((m) => <div key={m} className="absolute inset-x-0 border-t border-gray-100 dark:border-gray-700/70" style={{ top: (m - from) * ppm }} />)}
        {c.off?.map((o, k) => <div key={k} className="absolute inset-x-0 overflow-hidden px-1 pt-1 text-[11px] text-gray-500" style={{ top: (o.start - from) * ppm, height: (o.end - o.start) * ppm, backgroundImage: 'repeating-linear-gradient(45deg, rgba(148,163,184,.22) 0 6px, transparent 6px 12px)' }}>{(o.end - o.start) * ppm > 30 ? (o.label ?? 'No disponible') : ''}</div>)}
        {mine.map((it) => { const l = lanes[it.id]; const top = (it.start - from) * ppm, h = Math.max(22, (it.end - it.start) * ppm - 2);
          return <button key={it.id} onClick={() => onSelect?.(it.id)} aria-pressed={selected === it.id} className={cx('absolute overflow-hidden rounded-md border-l-4 px-2 py-1 text-left text-xs shadow-sm hover:brightness-95', TONE_CLS[it.tone], selected === it.id && 'ring-2 ring-blue-500')} style={{ top, height: h, left: `calc(${(l.lane / l.n) * 100}% + 2px)`, width: `calc(${100 / l.n}% - 4px)` }}>
            <div className="truncate font-semibold">{it.title}</div>{h > 34 && it.sub && <div className="truncate opacity-80">{it.sub}</div>}{h > 50 && <div className="opacity-70">{hhmm2(it.start)} – {hhmm2(it.end)}</div>}</button>; })}
        {c.today && nowMin != null && nowMin >= from && nowMin <= to && <div aria-hidden className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-red-500" style={{ top: (nowMin - from) * ppm }} />}
      </div>); })}
    </div></div>);
}
