import { Injectable } from '@nestjs/common';
import { createHmac, createHash } from 'crypto';
import { DateTime } from 'luxon';
import { Prisma, Appointment, Customer, Organization } from '@prisma/client';
import { planOf } from '../common/plans';

export const manageToken = (apptId: string) => createHmac('sha256', process.env.JWT_SECRET!).update('manage:' + apptId).digest('hex');
export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

const TEXT: Record<string, string> = {
  new_request: 'recibimos tu solicitud. Todavía NO está confirmada: el negocio debe aprobarla.',
  confirmed: 'tu turno está confirmado.', rejected: 'no pudimos aceptar tu solicitud.',
  cancelled: 'tu turno fue cancelado.', rescheduled: 'tu turno fue reprogramado.', reminder: 'te recordamos tu turno.',
};

/** Crea trabajos en la tabla outbox DENTRO de la transacción de la reserva: no se envía nada hasta que el commit ocurre. */
@Injectable()
export class NotificationsService {
  async enqueue(tx: Prisma.TransactionClient, org: Organization, appt: Appointment, cust: Customer, event: string, extra = '', ownerEmail?: string) {
    const when = DateTime.fromJSDate(appt.startsAt, { zone: org.timezone }).setLocale('es').toFormat("cccc d 'de' LLLL, HH:mm 'hs'");
    const link = `${process.env.APP_URL}/t/${manageToken(appt.id)}`;
    const body = `Hola ${cust.name}, ${TEXT[event] ?? 'novedades de tu turno'} ${org.name}: ${appt.serviceName}, ${when}. Gestioná tu turno: ${link}`;
    const rows: Prisma.NotificationJobCreateManyInput[] = [];
    const base = { organizationId: org.id, appointmentId: appt.id, event };
    // Si el turno se tomó en otra app del ecosistema, los avisos al cliente los manda esa app: así no recibe dos veces lo mismo.
    const elsewhere = appt.createdBy.startsWith('eco:');
    if (!elsewhere && org.notifyEmail && cust.email && cust.consentEmail)
      rows.push({ ...base, channel: 'EMAIL', recipient: cust.email, payload: { subject: `Tu turno en ${org.name}`, text: body }, idempotencyKey: `${appt.id}:${event}:EMAIL:${extra}` });
    if (!elsewhere && org.notifyWhatsapp && planOf(org.plan).whatsapp && cust.consentWhatsapp)
      rows.push({ ...base, channel: 'WHATSAPP', recipient: cust.phone, payload: { vars: [cust.name, appt.serviceName, when, link], text: body }, idempotencyKey: `${appt.id}:${event}:WHATSAPP:${extra}` });
    if (event === 'new_request' && ownerEmail) // aviso interno al propietario
      rows.push({ ...base, channel: 'EMAIL', recipient: ownerEmail, payload: { subject: 'Nueva solicitud de turno', text: `${cust.name} solicitó ${appt.serviceName} el ${when}. Revisala en tu panel.` }, idempotencyKey: `${appt.id}:${event}:OWNER:${extra}` });
    if (rows.length) await tx.notificationJob.createMany({ data: rows, skipDuplicates: true });
  }
}
