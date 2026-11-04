import { computeSlots } from '../src/availability/compute-slots';

const TZ = 'America/Argentina/Buenos_Aires';             // UTC-3 todo el año
const hours = [{ weekday: 1, startMin: 540, endMin: 720 }]; // lunes 09:00-12:00
const base = { date: '2026-11-02', tz: TZ, hours, blocks: [], appointments: [], durationMin: 60, now: new Date('2026-10-01T00:00:00Z') };
const hhmm = (d: Date) => d.toISOString().slice(11, 16);

describe('computeSlots', () => {
  it('genera horarios dentro del horario laboral (UTC-3)', () => {
    expect(computeSlots(base).map(hhmm)).toEqual(['12:00', '12:30', '13:00', '13:30', '14:00']);
  });
  it('excluye un turno existente y respeta duración', () => {
    const appointments = [{ start: new Date('2026-11-02T12:30:00Z'), end: new Date('2026-11-02T13:30:00Z') }];
    expect(computeSlots({ ...base, appointments }).map(hhmm)).toEqual(['13:30', '14:00']);
  });
  it('excluye bloqueos y días sin atención', () => {
    expect(computeSlots({ ...base, date: '2026-11-03' })).toEqual([]);
    const blocks = [{ start: new Date('2026-11-02T12:00:00Z'), end: new Date('2026-11-02T15:00:00Z') }];
    expect(computeSlots({ ...base, blocks })).toEqual([]);
  });
  it('respeta el aviso mínimo', () => {
    const now = new Date('2026-11-02T12:10:00Z');
    expect(computeSlots({ ...base, now, minNoticeMin: 60 }).map(hhmm)).toEqual(['13:30', '14:00']);
  });
  it('el buffer del servicio reduce los horarios', () => {
    expect(computeSlots({ ...base, bufferMin: 30, stepMin: 60 }).map(hhmm)).toEqual(['12:00', '13:00']);
  });
});
