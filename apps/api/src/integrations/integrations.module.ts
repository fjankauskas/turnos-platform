import { Controller, Get, Injectable, Module, Query, Res } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../common/prisma.service';
import { decrypt, encrypt } from '../common/crypto';
import { planOf } from '../common/plans';

const MP = 'https://api.mercadopago.com';
const mpFetch = async (token: string, path: string, init: RequestInit = {}) => {
  const r = await fetch(MP + path, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
  if (!r.ok) throw new Error(`MercadoPago ${r.status}`);
  return r.json() as Promise<any>;
};

/** Mercado Pago: cobro de señas con la cuenta de cada negocio y suscripciones con la cuenta de la plataforma. */
@Injectable()
export class MpClient {
  constructor(private db: PrismaService) {}
  async saveToken(orgId: string, accessToken: string) {
    await mpFetch(accessToken, '/users/me');                  // valida la credencial antes de guardarla
    const config = { accessToken: encrypt(accessToken) };
    await this.db.integration.upsert({ where: { organizationId_kind: { organizationId: orgId, kind: 'MERCADOPAGO' } }, update: { config, status: 'ACTIVE' }, create: { organizationId: orgId, kind: 'MERCADOPAGO', config, status: 'ACTIVE' } });
  }
  async token(orgId: string) {
    const i = await this.db.integration.findUnique({ where: { organizationId_kind: { organizationId: orgId, kind: 'MERCADOPAGO' } } });
    return i?.status === 'ACTIVE' ? decrypt((i.config as any).accessToken) : null;
  }
  async enabled(orgId: string) { return !!(await this.token(orgId)); }
  async createPreference(orgId: string, a: { id: string; title: string; amountCents: number; slug: string; manageToken: string }) {
    const t = (await this.token(orgId))!;
    const p = await mpFetch(t, '/checkout/preferences', { method: 'POST', body: JSON.stringify({
      items: [{ title: a.title, quantity: 1, currency_id: 'ARS', unit_price: a.amountCents / 100 }], external_reference: a.id,
      notification_url: `${process.env.API_URL}/payments/mp/webhook/${orgId}`, back_urls: { success: `${process.env.APP_URL}/t/${a.manageToken}`, failure: `${process.env.APP_URL}/t/${a.manageToken}`, pending: `${process.env.APP_URL}/t/${a.manageToken}` },
      auto_return: 'approved', expires: true, expiration_date_to: new Date(Date.now() + 30 * 60_000).toISOString() }) });
    return p.init_point as string;
  }
  async getPayment(orgId: string, id: string) { return mpFetch((await this.token(orgId))!, `/v1/payments/${encodeURIComponent(id)}`); }
  // --- suscripciones de la plataforma ---
  async createPreapproval(orgId: string, plan: 'PRO' | 'PREMIUM', payerEmail: string) {
    const price = planOf(plan).priceArs;
    const r = await mpFetch(process.env.MP_PLATFORM_TOKEN!, '/preapproval', { method: 'POST', body: JSON.stringify({ reason: `Plan ${plan}`, external_reference: `${orgId}|${plan}`, payer_email: payerEmail,
      auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: price, currency_id: 'ARS' }, back_url: `${process.env.APP_URL}/admin`, status: 'pending' }) });
    return r.init_point as string;
  }
  getPreapproval(id: string) { return mpFetch(process.env.MP_PLATFORM_TOKEN!, `/preapproval/${encodeURIComponent(id)}`); }
}

/** Google Calendar: envía los turnos confirmados al calendario del propietario (sincronización unidireccional). */
@Injectable()
export class GcalService {
  constructor(private db: PrismaService, private jwt: JwtService) {}
  async authUrl(orgId: string) {
    const state = await this.jwt.signAsync({ orgId, k: 'gcal' }, { expiresIn: '10m' });
    return 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: `${process.env.API_URL}/integrations/google/callback`,
      response_type: 'code', access_type: 'offline', prompt: 'consent', scope: 'https://www.googleapis.com/auth/calendar.events', state });
  }
  async exchange(code: string, state: string) {
    const { orgId, k } = await this.jwt.verifyAsync(state); if (k !== 'gcal') throw new Error('estado inválido');
    const r: any = await (await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, redirect_uri: `${process.env.API_URL}/integrations/google/callback`, grant_type: 'authorization_code' }) })).json();
    if (!r.refresh_token) throw new Error('Google no devolvió refresh_token');
    const config = { refreshToken: encrypt(r.refresh_token) };
    await this.db.integration.upsert({ where: { organizationId_kind: { organizationId: orgId, kind: 'GOOGLE_CALENDAR' } }, update: { config, status: 'ACTIVE' }, create: { organizationId: orgId, kind: 'GOOGLE_CALENDAR', config, status: 'ACTIVE' } });
  }
  private async access(orgId: string) {
    const i = await this.db.integration.findUnique({ where: { organizationId_kind: { organizationId: orgId, kind: 'GOOGLE_CALENDAR' } } });
    if (i?.status !== 'ACTIVE') return null;
    const r: any = await (await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, refresh_token: decrypt((i.config as any).refreshToken), grant_type: 'refresh_token' }) })).json();
    return r.access_token as string | null;
  }
  async sync(apptId: string) {
    const a = await this.db.appointment.findUnique({ where: { id: apptId }, include: { customer: true, organization: true } });
    if (!a || !planOf(a.organization.plan).gcal) return;
    const tok = await this.access(a.organizationId); if (!tok) return;
    const H = { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, base = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
    if (a.status === 'CONFIRMED') {
      const ev = JSON.stringify({ summary: `${a.serviceName} · ${a.customer.name}`, description: `Tel: ${a.customer.phone}`,
        start: { dateTime: a.startsAt.toISOString() }, end: { dateTime: a.endsAt.toISOString() } });
      if (a.googleEventId) await fetch(`${base}/${a.googleEventId}`, { method: 'PUT', headers: H, body: ev });
      else { const r: any = await (await fetch(base, { method: 'POST', headers: H, body: ev })).json(); if (r.id) await this.db.appointment.update({ where: { id: a.id }, data: { googleEventId: r.id } }); }
    } else if (a.googleEventId && ['CANCELLED_CUSTOMER', 'CANCELLED_BUSINESS', 'REJECTED'].includes(a.status)) {
      await fetch(`${base}/${a.googleEventId}`, { method: 'DELETE', headers: H });
      await this.db.appointment.update({ where: { id: a.id }, data: { googleEventId: null } });
    }
  }
}

@Controller('integrations/google')
export class GoogleCallback {
  constructor(private g: GcalService) {}
  @Get('callback') async cb(@Query('code') code: string, @Query('state') state: string, @Res() res: any) {
    try { await this.g.exchange(code, state); res.redirect(`${process.env.APP_URL}/admin?google=ok`); } catch { res.redirect(`${process.env.APP_URL}/admin?google=error`); }
  }
}
@Module({ controllers: [GoogleCallback], providers: [MpClient, GcalService], exports: [MpClient, GcalService] })
export class IntegrationsModule {}
