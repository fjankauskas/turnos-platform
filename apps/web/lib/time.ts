export const addDays = (s: string, n: number) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const today = (tz: string) => new Date().toLocaleDateString('en-CA', { timeZone: tz });
/** Instante UTC en que empieza el día `day` (AAAA-MM-DD) en la zona `tz`. */
export function dayStart(day: string, tz: string) {
  const utc = new Date(day + 'T00:00:00Z');
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(utc);
  const g = (t: string) => +parts.find((p) => p.type === t)!.value;
  const asLocal = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second'));
  return new Date(utc.getTime() - (asLocal - utc.getTime()));
}
/** Convierte el valor de un <input type="datetime-local"> (hora del negocio) a ISO UTC. */
export function zonedToIso(local: string, tz: string) { const [d, t] = local.split('T'); const [h, m] = t.split(':').map(Number); return new Date(dayStart(d, tz).getTime() + (h * 60 + m) * 60_000).toISOString(); }
export const fmtDay = (day: string, o: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(day + 'T12:00:00Z').toLocaleDateString('es-AR', { ...o, timeZone: 'UTC' });
export const toMin = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
export const toHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export function minutesOfDay(iso: string, tz: string) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso));
  return +p.find((x) => x.type === 'hour')!.value * 60 + +p.find((x) => x.type === 'minute')!.value;
}
