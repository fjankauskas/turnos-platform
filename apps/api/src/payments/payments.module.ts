import { Body, Controller, Headers, HttpCode, Module, Param, Post, Query } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { PrismaService } from '../common/prisma.service';
import { IntegrationsModule, MpClient } from '../integrations/integrations.module';
import { AppointmentsModule } from '../appointments/appointments.module';
import { AppointmentsService } from '../appointments/appointments.service';
import { audit } from '../common/audit';

/** Valida la firma x-signature de Mercado Pago cuando MP_WEBHOOK_SECRET está configurado. */
function validSignature(sig: string | undefined, reqId: string | undefined, dataId: string | undefined) {
  const secret = process.env.MP_WEBHOOK_SECRET; if (!secret) return process.env.NODE_ENV !== 'production';
  const ts = /ts=([^,]+)/.exec(sig ?? '')?.[1], v1 = /v1=([^,]+)/.exec(sig ?? '')?.[1]; if (!ts || !v1) return false;
  const mine = createHmac('sha256', secret).update(`id:${dataId};request-id:${reqId};ts:${ts};`).digest('hex');
  return mine.length === v1.length && timingSafeEqual(Buffer.from(mine), Buffer.from(v1));
}

@Controller('payments/mp')
export class PaymentsController {
  constructor(private db: PrismaService, private mp: MpClient, private appts: AppointmentsService) {}

  /** Seña de un turno: el pago se verifica SIEMPRE consultando a Mercado Pago desde el servidor, nunca confiando en el cuerpo del webhook. */
  @Post('webhook/:orgId') @HttpCode(200)
  async deposit(@Param('orgId') orgId: string, @Query('data.id') qid: string, @Body() body: any, @Headers('x-signature') sig?: string, @Headers('x-request-id') rid?: string) {
    const id = String(qid ?? body?.data?.id ?? ''); if (!id || !validSignature(sig, rid, id)) return { ignored: true };
    const p = await this.mp.getPayment(orgId, id);
    const appt = await this.db.appointment.findFirst({ where: { id: String(p.external_reference), organizationId: orgId }, include: { service: true } });
    if (!appt) return { ignored: true };
    const cents = Math.round(p.transaction_amount * 100);
    await this.db.payment.upsert({ where: { externalId: id }, update: { status: p.status }, create: { organizationId: orgId, appointmentId: appt.id, provider: 'MERCADOPAGO', externalId: id, amountCents: cents, status: p.status } });
    if (p.status === 'approved' && cents >= (appt.service.depositCents ?? 0)) {
      if (appt.status === 'PENDING') await this.appts.transition(orgId, appt.id, 'CONFIRMED', 'mercadopago');
      else await audit(this.db, { organizationId: orgId, action: 'payment.needs_review', entity: 'Appointment', entityId: appt.id, meta: { reason: 'pago aprobado con turno no pendiente (posible reembolso)' } });
    }
    return { ok: true };
  }

  @Post('platform-webhook') @HttpCode(200)
  async platform(@Query('data.id') qid: string, @Body() body: any, @Headers('x-signature') sig?: string, @Headers('x-request-id') rid?: string) {
    const id = String(qid ?? body?.data?.id ?? ''); if (!id || !validSignature(sig, rid, id)) return { ignored: true };
    const pre = await this.mp.getPreapproval(id);
    const [orgId, plan] = String(pre.external_reference ?? '').split('|'); if (!orgId || !['PRO', 'PREMIUM'].includes(plan)) return { ignored: true };
    const active = pre.status === 'authorized';
    await this.db.$transaction([
      this.db.subscription.upsert({ where: { organizationId: orgId }, update: { plan, status: pre.status, externalId: id }, create: { organizationId: orgId, plan, status: pre.status, externalId: id } }),
      this.db.organization.update({ where: { id: orgId }, data: { plan: active ? plan : 'FREE' } })]);
    await audit(this.db, { organizationId: orgId, action: `subscription.${pre.status}`, meta: { plan } });
    return { ok: true };
  }
}
@Module({ imports: [IntegrationsModule, AppointmentsModule], controllers: [PaymentsController] })
export class PaymentsModule {}
