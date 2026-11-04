import { Injectable } from '@nestjs/common';
import { DateTime } from 'luxon';
import { PrismaService } from '../common/prisma.service';
import { computeSlots } from './compute-slots';

@Injectable()
export class AvailabilityService {
  constructor(private db: PrismaService) {}

  /** Una semana de horarios libres agrupados por día y, si se pide, el próximo turno disponible desde hoy (hasta 30 días). */
  async range(orgId: string, serviceId: string, from: string, days: number, professionalId?: string, withNext = false) {
    const org = await this.db.organization.findUniqueOrThrow({ where: { id: orgId } });
    const out: Record<string, { time: string; professionalId: string }[]> = {};
    for (let i = 0; i < days; i++) { const d = DateTime.fromISO(from, { zone: org.timezone }).plus({ days: i }).toISODate()!; out[d] = await this.slots(orgId, serviceId, d, professionalId); }
    let next: { date: string; time: string } | null | undefined;
    if (withNext) {
      next = null; const t0 = DateTime.now().setZone(org.timezone).startOf('day');
      for (let i = 0; i < 30 && !next; i++) { const d = t0.plus({ days: i }).toISODate()!; const s = d in out ? out[d] : await this.slots(orgId, serviceId, d, professionalId); if (s.length) next = { date: d, time: s[0].time }; }
    }
    return { days: out, next };
  }

  /** Horarios libres de un profesional (o de todos, si no se elige) para un servicio y día. */
  async slots(orgId: string, serviceId: string, date: string, professionalId?: string) {
    const org = await this.db.organization.findUniqueOrThrow({ where: { id: orgId } });
    const svc = await this.db.service.findFirstOrThrow({ where: { id: serviceId, organizationId: orgId, active: true } });
    // Un profesional sin servicios asignados atiende todos; si tiene asignaciones, solo esas.
    const pros = (await this.db.professional.findMany({
      where: { organizationId: orgId, active: true, ...(professionalId ? { id: professionalId } : {}) }, include: { services: true } }))
      .filter((p) => !p.services.length || p.services.some((s) => s.serviceId === serviceId));
    const dayStart = DateTime.fromISO(date, { zone: org.timezone }).startOf('day');
    const [from, to] = [dayStart.toJSDate(), dayStart.endOf('day').toJSDate()], now = new Date();
    const result: { time: string; professionalId: string }[] = [];
    for (const p of pros) {
      const [hours, blocks, appts] = await Promise.all([
        this.db.businessHour.findMany({ where: { organizationId: orgId, OR: [{ professionalId: p.id }, { professionalId: null }] } }),
        this.db.availabilityException.findMany({ where: { organizationId: orgId, OR: [{ professionalId: p.id }, { professionalId: null }], startsAt: { lt: to }, endsAt: { gt: from } } }),
        this.db.appointment.findMany({ where: { professionalId: p.id, status: { in: ['PENDING', 'CONFIRMED'] }, startsAt: { lt: to }, endsAt: { gt: from } } }),
      ]);
      const own = hours.filter((h) => h.professionalId === p.id);
      const live = appts.filter((a) => !(a.status === 'PENDING' && a.holdExpiresAt && a.holdExpiresAt < now));
      for (const s of computeSlots({
        date, tz: org.timezone, hours: own.length ? own : hours, blocks: blocks.map((e) => ({ start: e.startsAt, end: e.endsAt })),
        appointments: live.map((a) => ({ start: a.startsAt, end: a.endsAt })),
        durationMin: svc.durationMin, bufferMin: svc.bufferMin, minNoticeMin: org.minNoticeMinutes,
      })) result.push({ time: s.toISOString(), professionalId: p.id });
    }
    return result.sort((a, b) => a.time.localeCompare(b.time));
  }
}
