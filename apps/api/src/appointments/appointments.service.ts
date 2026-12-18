import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ApptStatus, Organization, Prisma } from '@prisma/client';
import { DateTime } from 'luxon';
import { randomUUID } from 'crypto';
import { PrismaService } from '../common/prisma.service';
import { AvailabilityService } from '../availability/availability.service';
import { NotificationsService, manageToken, hashToken } from '../notifications/notifications.service';
import { audit } from '../common/audit';
import { planOf } from '../common/plans';
import { MpClient, GcalService } from '../integrations/integrations.module';

const ALLOWED: Record<string, ApptStatus[]> = {
  PENDING: ['CONFIRMED', 'REJECTED', 'CANCELLED_BUSINESS', 'CANCELLED_CUSTOMER'],
  CONFIRMED: ['CANCELLED_BUSINESS', 'CANCELLED_CUSTOMER', 'COMPLETED', 'NO_SHOW'],
};
const EVENT: Partial<Record<ApptStatus, string>> = { CONFIRMED: 'confirmed', REJECTED: 'rejected', CANCELLED_BUSINESS: 'cancelled', CANCELLED_CUSTOMER: 'cancelled' };
const isOverlap = (e: any) => e?.code === '23P01' || String(e?.message).includes('appt_no_overlap');

export interface BookInput { serviceId: string; professionalId?: string; startsAt: string; name: string; phone: string; email?: string; notes?: string; consentWhatsapp?: boolean;
  /** Reserva que llega de otra app del ecosistema: no cambia los datos de un cliente que ya existe con ese teléfono y guarda el pedido para no repetirlo. */
  eco?: { connectionId: string; idempotencyKey: string; requestHash: string } }

@Injectable()
export class AppointmentsService {
  constructor(private db: PrismaService, private av: AvailabilityService, private notif: NotificationsService, private mp: MpClient, private gcal: GcalService) {}

  async book(org: Organization, i: BookInput, actor = 'customer') {
    const start = new Date(i.startsAt);
    const date = DateTime.fromJSDate(start, { zone: org.timezone }).toISODate()!;
    // 1) el horario debe figurar como disponible (horarios, bloqueos, aviso mínimo)
    const free = (await this.av.slots(org.id, i.serviceId, date, i.professionalId)).filter((s) => s.time === start.toISOString());
    if (!free.length) throw new ConflictException('Ese horario ya no está disponible');
    const svc = await this.db.service.findFirstOrThrow({ where: { id: i.serviceId, organizationId: org.id } });
    const owner = await this.db.membership.findFirst({ where: { organizationId: org.id, role: 'OWNER' }, include: { user: true } });
    const monthStart = DateTime.now().setZone(org.timezone).startOf('month').toJSDate();
    if ((await this.db.appointment.count({ where: { organizationId: org.id, createdAt: { gte: monthStart } } })) >= planOf(org.plan).monthlyAppts)
      throw new ForbiddenException('El negocio alcanzó el límite mensual de turnos de su plan');
    const needsDeposit = !!svc.depositCents && planOf(org.plan).payments && (await this.mp.enabled(org.id));
    const status: ApptStatus = !needsDeposit && org.confirmMode === 'AUTO' ? 'CONFIRMED' : 'PENDING';
    const end = new Date(start.getTime() + svc.durationMin * 60_000);
    // 2) alta atómica; la restricción EXCLUDE de PostgreSQL es la defensa final contra la doble reserva concurrente
    let res: { id: string; status: ApptStatus; manageToken: string };
    try {
      res = await this.db.$transaction(async (tx) => {
        const customer = await tx.customer.upsert({
          where: { organizationId_phone: { organizationId: org.id, phone: i.phone } },
          update: i.eco ? {} : { name: i.name, email: i.email ?? undefined, consentWhatsapp: i.consentWhatsapp ?? undefined },
          create: { organizationId: org.id, name: i.name, phone: i.phone, email: i.email, consentWhatsapp: !!i.consentWhatsapp } });
        const id = randomUUID();
        const appt = await tx.appointment.create({ data: {
          id, organizationId: org.id, customerId: customer.id, professionalId: free[0].professionalId, serviceId: svc.id,
          startsAt: start, endsAt: end, status, confirmationMode: org.confirmMode, serviceName: svc.name, durationMin: svc.durationMin,
          priceCents: svc.priceCents, customerNotes: i.notes, createdBy: actor, manageTokenHash: hashToken(manageToken(id)),
          holdExpiresAt: status === 'PENDING' ? new Date(Date.now() + (needsDeposit ? 30 : org.holdMinutes) * 60_000) : null } });
        await tx.appointmentEvent.create({ data: { appointmentId: id, actor, toStatus: status } });
        if (i.eco) await tx.ecoBooking.create({ data: { ...i.eco, appointmentId: id } });
        await this.notif.enqueue(tx, org, appt, customer, status === 'CONFIRMED' ? 'confirmed' : 'new_request', '', owner?.user.email);
        return { id, status, manageToken: manageToken(id) };
      });
    } catch (e) { if (isOverlap(e)) throw new ConflictException('Ese horario se acaba de ocupar'); throw e; }
    let paymentUrl: string | undefined;
    if (needsDeposit) paymentUrl = await this.mp.createPreference(org.id, { id: res.id, title: `Seña ${svc.name}`, amountCents: svc.depositCents!, slug: org.slug, manageToken: res.manageToken }).catch(() => undefined);
    if (res.status === 'CONFIRMED') this.gcal.sync(res.id).catch(() => undefined);
    return { ...res, paymentUrl, notify: { email: org.notifyEmail && !!i.email, whatsapp: org.notifyWhatsapp && planOf(org.plan).whatsapp && !!i.consentWhatsapp } };
  }

  async transition(orgId: string, id: string, to: ApptStatus, actor: string, reason?: string) {
    const r = await this.transitionTx(orgId, id, to, actor, reason); this.gcal.sync(id).catch(() => undefined); return r;
  }
  async reschedule(orgId: string, id: string, startsAt: string, actor: string) {
    const r = await this.rescheduleTx(orgId, id, startsAt, actor); this.gcal.sync(id).catch(() => undefined); return r;
  }
  private async transitionTx(orgId: string, id: string, to: ApptStatus, actor: string, reason?: string) {
    return this.db.$transaction(async (tx) => {
      const a = await tx.appointment.findFirst({ where: { id, organizationId: orgId }, include: { customer: true, organization: true } });
      if (!a) throw new NotFoundException();
      if (!ALLOWED[a.status]?.includes(to)) throw new BadRequestException(`No se puede pasar de ${a.status} a ${to}`);
      const up = await tx.appointment.update({ where: { id }, data: { status: to, cancellationReason: reason, holdExpiresAt: null } });
      await tx.appointmentEvent.create({ data: { appointmentId: id, actor, fromStatus: a.status, toStatus: to, detail: reason } });
      if (to === 'NO_SHOW') await tx.customer.update({ where: { id: a.customerId }, data: { noShows: { increment: 1 } } });
      if (EVENT[to]) await this.notif.enqueue(tx, a.organization, up, a.customer, EVENT[to]!);
      if (to.startsWith('CANCELLED') || to === 'REJECTED') await this.notifyWaitlist(tx, a);
      await audit(this.db, { organizationId: orgId, userId: actor, action: `appointment.${to}`, entity: 'Appointment', entityId: id });
      return up;
    });
  }

  private async rescheduleTx(orgId: string, id: string, startsAt: string, actor: string) {
    const a = await this.db.appointment.findFirst({ where: { id, organizationId: orgId }, include: { customer: true, organization: true } });
    if (!a || !['PENDING', 'CONFIRMED'].includes(a.status)) throw new BadRequestException();
    const start = new Date(startsAt), date = DateTime.fromJSDate(start, { zone: a.organization.timezone }).toISODate()!;
    const ok = (await this.av.slots(orgId, a.serviceId, date, a.professionalId)).some((s) => s.time === start.toISOString());
    if (!ok) throw new ConflictException('Horario no disponible');
    try {
      return await this.db.$transaction(async (tx) => {
        const up = await tx.appointment.update({ where: { id }, data: { startsAt: start, endsAt: new Date(start.getTime() + a.durationMin * 60_000) } });
        await tx.appointmentEvent.create({ data: { appointmentId: id, actor, fromStatus: a.status, toStatus: a.status,
          detail: `reprogramado desde ${a.startsAt.toISOString()}` } });
        await this.notif.enqueue(tx, a.organization, up, a.customer, 'rescheduled', start.toISOString());
        return up;
      });
    } catch (e) { if (isOverlap(e)) throw new ConflictException('Horario ocupado'); throw e; }
  }

  /** Gestión sin cuenta mediante token. Nunca expone datos de otros clientes. */
  async byToken(token: string) {
    const a = await this.db.appointment.findUnique({ where: { manageTokenHash: hashToken(token) }, include: { organization: { select: { name: true, slug: true, timezone: true } }, service: { select: { depositCents: true } } } });
    if (!a || a.endsAt.getTime() + 7 * 86_400_000 < Date.now()) throw new NotFoundException();
    return a;
  }
  async cancelByToken(token: string) {
    const a = await this.byToken(token);
    if (a.startsAt.getTime() - Date.now() < 2 * 3_600_000) throw new ForbiddenException('Ya no se puede cancelar online: contactá al negocio');
    return this.transition(a.organizationId, a.id, 'CANCELLED_CUSTOMER', 'customer');
  }

  /** Datos del turno para el cliente (sin información de terceros). */
  async view(token: string) {
    const a = await this.byToken(token);
    const canPay = a.status === 'PENDING' && !!a.service.depositCents && (!a.holdExpiresAt || a.holdExpiresAt > new Date()) && (await this.mp.enabled(a.organizationId));
    return { business: a.organization.name, slug: a.organization.slug, tz: a.organization.timezone, service: a.serviceName, serviceId: a.serviceId, startsAt: a.startsAt, durationMin: a.durationMin, status: a.status,
      canPay, depositCents: a.service.depositCents, canChange: ['PENDING', 'CONFIRMED'].includes(a.status) && a.startsAt.getTime() - Date.now() >= 2 * 3_600_000 };
  }
  /** Genera (o regenera) el link de pago de la seña de un turno pendiente. */
  async payLink(token: string) {
    const a = await this.byToken(token);
    if (a.status !== 'PENDING' || !a.service.depositCents || !(await this.mp.enabled(a.organizationId))) throw new BadRequestException('Este turno no tiene una seña pendiente');
    return { paymentUrl: await this.mp.createPreference(a.organizationId, { id: a.id, title: `Seña ${a.serviceName}`, amountCents: a.service.depositCents, slug: a.organization.slug, manageToken: token }) };
  }

  /** El cliente reprograma con su token, hasta 2 h antes. */
  async rescheduleByToken(token: string, startsAt: string) {
    const a = await this.byToken(token);
    if (a.startsAt.getTime() - Date.now() < 2 * 3_600_000) throw new ForbiddenException('Ya no se puede reprogramar online: contactá al negocio');
    return this.reschedule(a.organizationId, a.id, startsAt, 'customer');
  }

  /** Lista de espera: al liberarse un horario se avisa a quienes lo pidieron ese día. */
  private async notifyWaitlist(tx: Prisma.TransactionClient, a: { organizationId: string; serviceId: string; startsAt: Date; organization: Organization }) {
    const day = DateTime.fromJSDate(a.startsAt, { zone: a.organization.timezone }).startOf('day');
    const w = await tx.waitlistEntry.findMany({ where: { organizationId: a.organizationId, serviceId: a.serviceId, notifiedAt: null,
      date: { gte: day.toJSDate(), lt: day.plus({ days: 1 }).toJSDate() } }, take: 5 });
    for (const e of w) {
      await tx.notificationJob.createMany({ skipDuplicates: true, data: [{ organizationId: a.organizationId, channel: 'WHATSAPP', event: 'waitlist', recipient: e.phone,
        payload: { vars: [e.name, 'Horario liberado', day.toFormat('dd/LL'), `${process.env.APP_URL}/n/${a.organization.slug}`], text: 'Se liberó un horario' }, idempotencyKey: `wl:${e.id}` }] });
      await tx.waitlistEntry.update({ where: { id: e.id }, data: { notifiedAt: new Date() } });
    }
  }
}
