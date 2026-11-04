import { DateTime, Interval } from 'luxon';

export interface Hours { weekday: number; startMin: number; endMin: number }
export interface Busy { start: Date; end: Date }
export interface SlotInput {
  date: string;                // AAAA-MM-DD en la zona del negocio
  tz: string; hours: Hours[]; blocks: Busy[]; appointments: Busy[];
  durationMin: number; bufferMin?: number; stepMin?: number; minNoticeMin?: number; now?: Date;
}
/** Devuelve los inicios (UTC) en que cabe un servicio. Pura y testeable. */
export function computeSlots(i: SlotInput): Date[] {
  const day = DateTime.fromISO(i.date, { zone: i.tz });
  if (!day.isValid) return [];
  const weekday = day.weekday % 7; // luxon: lunes=1..domingo=7 -> 0=domingo
  const total = i.durationMin + (i.bufferMin ?? 0);
  const earliest = DateTime.fromJSDate(i.now ?? new Date()).plus({ minutes: i.minNoticeMin ?? 0 });
  const busy = [...i.blocks, ...i.appointments].map((b) => Interval.fromDateTimes(DateTime.fromJSDate(b.start), DateTime.fromJSDate(b.end)));
  const out: Date[] = [];
  for (const h of i.hours.filter((x) => x.weekday === weekday)) {
    for (let m = h.startMin; m + total <= h.endMin; m += i.stepMin ?? 30) {
      const start = day.startOf('day').plus({ minutes: m });
      const slot = Interval.fromDateTimes(start, start.plus({ minutes: total }));
      if (start < earliest) continue;
      if (busy.some((b) => b.overlaps(slot))) continue;
      out.push(start.toJSDate());
    }
  }
  return out;
}
