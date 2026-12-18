import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import { ApptStatus, EcoConnection, Organization, Prisma } from '@prisma/client';
import { createHash, createHmac, randomBytes, randomInt, randomUUID } from 'crypto';
import { DateTime } from 'luxon';
import { PrismaService } from '../common/prisma.service';
import { decrypt, encrypt } from '../common/crypto';
import { audit } from '../common/audit';
import { computeSlots } from '../availability/compute-slots';
import { AppointmentsService } from '../appointments/appointments.service';

const sha = (v: string) => createHash('sha256').update(v).digest('hex');
const CODE_MINUTES = 15, ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // sin letras ni números que se confunden
export /** Lo que se hace sólo acá. La otra app muestra estos accesos para no copiar las pantallas. */
const SECTIONS = [['Horarios y feriados', 'disponibilidad'], ['Servicios y señas', 'servicios'], ['Clientes', 'clientes'], ['Estadísticas', 'resumen'], ['Ajustes y avisos', 'ajustes']] as const;
const CAPABILITIES = ['catalog', 'availability', 'appointments', 'changes'];
const LIVE: ApptStatus[] = ['PENDING', 'CONFIRMED'];
const fail = (status: number, code: string, message: string): never => { throw new HttpException({ error: { code, message } }, status); };

/** Dirección de la App Hospital (el centro del ecosistema). Los avisos salen sólo hacia ahí. */
export const hubUrl = () => (process.env.ECOSYSTEM_HUB_URL ?? '').trim().replace(/\/+$/, '') || null;
export const signEco = (secret: string, ts: string, id: string, body: string) => `v1=${createHmac('sha256', secret).update(`${ts}.${id}.${body}`).digest('hex')}`;

/** Conexión con otras apps: cada una entra con su propia clave, ve sólo la organización que la autorizó y nunca los datos de otros clientes. */
@Injectable()
export class EcosystemService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(private db: PrismaService, private appts: AppointmentsService) {}
  onModuleInit() { if (hubUrl()) this.timer = setInterval(() => this.relay().catch((e) => console.error('ecosistema', e.message)), 3_000); }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  // ——— Panel del negocio
  async panel(orgId: string) {
    const rows = await this.db.ecoConnection.findMany({ where: { organizationId: orgId, status: 'ACTIVE' }, orderBy: { createdAt: 'desc' } });
    return { available: !!hubUrl(), connections: rows.map((c) => ({ id: c.id, partner: c.partner, partnerOrgName: c.partnerOrgName, createdAt: c.createdAt, lastSeenAt: c.lastSeenAt, problem: c.lastError })), apps: await this.siblings() };
  }
  /** Las otras apps, con los textos que publica la App Hospital. Si no responde, el panel sigue funcionando sin esa parte. */
  private cache?: { at: number; apps: unknown[] };
  private async siblings() {
    const hub = hubUrl(); if (!hub) return [];
    if (this.cache && Date.now() - this.cache.at < 10 * 60_000) return this.cache.apps;
    try {
      const r = await fetch(`${hub}/api/v1/ecosystem/apps?for=turnos`, { signal: AbortSignal.timeout(3000) });
      if (r.ok) this.cache = { at: Date.now(), apps: ((await r.json()) as { apps: unknown[] }).apps };
    } catch { /* se muestra lo último que se tenía */ }
    return this.cache?.apps ?? [];
  }
  async createCode(orgId: string, userId: string) {
    if (!hubUrl()) throw new BadRequestException('Falta configurar ECOSYSTEM_HUB_URL');
    try { encrypt('prueba'); } catch { throw new BadRequestException('Falta configurar ENCRYPTION_KEY: la conexión guarda una clave cifrada'); }
    const code = 'TUR-' + Array.from({ length: 12 }, (_, i) => (i && i % 4 === 0 ? '-' : '') + ALPHABET[randomInt(ALPHABET.length)]).join('');
    await this.db.ecoLinkCode.updateMany({ where: { organizationId: orgId, usedAt: null }, data: { expiresAt: new Date() } });   // vale sólo el último
    const row = await this.db.ecoLinkCode.create({ data: { organizationId: orgId, createdBy: userId, codeHash: sha(code), expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000) } });
    await audit(this.db, { organizationId: orgId, userId, action: 'ecosystem.code' });
    return { code, expiresAt: row.expiresAt };
  }
  async revoke(orgId: string, id: string, userId: string) {
    const r = await this.db.ecoConnection.updateMany({ where: { id, organizationId: orgId, status: 'ACTIVE' }, data: { status: 'REVOKED', revokedAt: new Date() } });
    if (!r.count) throw new NotFoundException();
    await audit(this.db, { organizationId: orgId, userId, action: 'ecosystem.revoke', entity: 'EcoConnection', entityId: id });
    return { ok: true };
  }

  // ——— Conexión
  async connect(i: { code: string; partner: string; organization: { id: string; name: string }; callbackUrl: string }) {
    const hub = hubUrl(); if (!hub) return fail(503, 'not_configured', 'Turnos no tiene configurado el ecosistema');
    if (!i.callbackUrl.startsWith(`${hub}/`)) return fail(400, 'bad_callback', 'La dirección de avisos no es de la App Hospital configurada');
    const codeHash = sha(i.code.trim().toUpperCase()), apiKey = `eco_tur_${randomBytes(32).toString('base64url')}`, signingSecret = randomBytes(32).toString('hex');
    const conn = await this.db.$transaction(async (tx) => {
      // Se consume en el mismo paso que se comprueba: dos pedidos a la vez no pueden usar el mismo código.
      const used = await tx.ecoLinkCode.updateMany({ where: { codeHash, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
      if (!used.count) return null;
      const code = await tx.ecoLinkCode.findUniqueOrThrow({ where: { codeHash }, include: { organization: true } });
      if (code.organization.suspended) return null;
      await tx.ecoConnection.updateMany({ where: { organizationId: code.organizationId, partner: i.partner, status: 'ACTIVE' }, data: { status: 'REVOKED', revokedAt: new Date() } });
      return tx.ecoConnection.create({ data: { organizationId: code.organizationId, partner: i.partner, partnerOrgId: i.organization.id, partnerOrgName: i.organization.name, keyHash: sha(apiKey), signingSecret: encrypt(signingSecret), callbackUrl: i.callbackUrl, createdBy: code.createdBy, pingedAt: new Date() }, include: { organization: true } });
    });
    if (!conn) return fail(404, 'invalid_code', 'El código no es válido o ya venció. Generá uno nuevo en Turnos.');
    await audit(this.db, { organizationId: conn.organizationId, userId: conn.createdBy, action: 'ecosystem.connect', entity: 'EcoConnection', entityId: conn.id, meta: { partner: i.partner, name: i.organization.name } });
    return { connectionId: conn.id, apiKey, signingSecret, ...this.describe(conn.organization) };
  }
  describe(o: Organization) { return { organization: { id: o.id, name: o.name, plan: o.plan, timezone: o.timezone, confirmMode: o.confirmMode }, capabilities: CAPABILITIES, panelUrl: `${process.env.APP_URL ?? ''}/admin`, publicUrl: `${process.env.APP_URL ?? ''}/n/${o.slug}`, links: SECTIONS.map(([label, key]) => ({ label, url: `${process.env.APP_URL ?? ''}/admin?seccion=${key}` })) }; }
  async authenticate(header?: string) {
    const key = /^Bearer (eco_tur_[\w-]{20,})$/.exec(header ?? '')?.[1]; if (!key) throw new UnauthorizedException();
    const c = await this.db.ecoConnection.findUnique({ where: { keyHash: sha(key) }, include: { organization: true } });
    if (!c || c.status !== 'ACTIVE') throw new UnauthorizedException();
    if (c.organization.suspended) throw new ForbiddenException();
    if (!c.lastSeenAt || Date.now() - c.lastSeenAt.getTime() > 60_000) await this.db.ecoConnection.update({ where: { id: c.id }, data: { lastSeenAt: new Date() } });
    return c;
  }
  async disconnect(c: EcoConnection) { await this.db.ecoConnection.update({ where: { id: c.id }, data: { status: 'REVOKED', revokedAt: new Date() } }); await audit(this.db, { organizationId: c.organizationId, action: 'ecosystem.disconnect', entity: 'EcoConnection', entityId: c.id }); return { ok: true }; }

  // ——— Agenda
  async catalog(o: Organization) {
    const [services, pros] = await Promise.all([
      this.db.service.findMany({ where: { organizationId: o.id, active: true }, select: { id: true, name: true, durationMin: true, priceCents: true, depositCents: true }, orderBy: { name: 'asc' } }),
      this.db.professional.findMany({ where: { organizationId: o.id, active: true }, select: { id: true, name: true, services: { select: { serviceId: true } } }, orderBy: { name: 'asc' } })]);
    return { timezone: o.timezone, confirmMode: o.confirmMode, services, professionals: pros.map((p) => ({ id: p.id, name: p.name, serviceIds: p.services.map((x) => x.serviceId) })) };   // serviceIds vacío = ofrece todos
  }
  /** Los mismos horarios que muestra la página pública, para varios días y con pocas consultas. */
  async availability(o: Organization, q: { professionalId: string; serviceId: string; from: string; days: number }) {
    const [svc, pro] = await Promise.all([this.db.service.findFirst({ where: { id: q.serviceId, organizationId: o.id, active: true } }), this.db.professional.findFirst({ where: { id: q.professionalId, organizationId: o.id, active: true }, include: { services: true } })]);
    if (!svc || !pro || (pro.services.length && !pro.services.some((s) => s.serviceId === svc.id))) return fail(404, 'not_offered', 'Ese profesional ya no ofrece ese servicio en Turnos');
    const start = DateTime.fromISO(q.from, { zone: o.timezone }).startOf('day'); if (!start.isValid) return fail(400, 'bad_date', 'La fecha no es válida');
    const end = start.plus({ days: q.days }), [lo, hi] = [start.toJSDate(), end.toJSDate()], now = new Date();
    const [hours, blocks, appts] = await Promise.all([
      this.db.businessHour.findMany({ where: { organizationId: o.id, OR: [{ professionalId: pro.id }, { professionalId: null }] } }),
      this.db.availabilityException.findMany({ where: { organizationId: o.id, OR: [{ professionalId: pro.id }, { professionalId: null }], startsAt: { lt: hi }, endsAt: { gt: lo } } }),
      this.db.appointment.findMany({ where: { professionalId: pro.id, status: { in: LIVE }, startsAt: { lt: hi }, endsAt: { gt: lo } } })]);
    const own = hours.filter((h) => h.professionalId === pro.id), live = appts.filter((a) => !(a.status === 'PENDING' && a.holdExpiresAt && a.holdExpiresAt < now)), slots: { startsAt: string; endsAt: string }[] = [];
    for (let d = start; d < end; d = d.plus({ days: 1 }))
      for (const s of computeSlots({ date: d.toISODate()!, tz: o.timezone, hours: own.length ? own : hours, blocks: blocks.map((e) => ({ start: e.startsAt, end: e.endsAt })), appointments: live.map((a) => ({ start: a.startsAt, end: a.endsAt })), durationMin: svc.durationMin, bufferMin: svc.bufferMin, minNoticeMin: o.minNoticeMinutes }))
        slots.push({ startsAt: s.toISOString(), endsAt: new Date(s.getTime() + svc.durationMin * 60_000).toISOString() });
    return { service: { id: svc.id, name: svc.name, durationMin: svc.durationMin, depositCents: svc.depositCents }, professional: { id: pro.id, name: pro.name }, from: q.from, days: q.days, slots };
  }
  private view(a: { id: string; status: ApptStatus; startsAt: Date; endsAt: Date; holdExpiresAt: Date | null; cancellationReason: string | null; serviceName: string }) { return { id: a.id, status: a.status, startsAt: a.startsAt, endsAt: a.endsAt, holdExpiresAt: a.holdExpiresAt, reason: a.cancellationReason, service: a.serviceName }; }
  private async mine(c: EcoConnection, id: string) {
    const a = await this.db.appointment.findFirst({ where: { id, organizationId: c.organizationId, createdBy: { startsWith: 'eco:' } } });   // sólo los turnos que pidió el ecosistema
    return a ?? fail(404, 'not_found', 'Ese turno no existe en Turnos');
  }
  async book(c: EcoConnection & { organization: Organization }, key: string | undefined, b: { professionalId: string; serviceId: string; startsAt: string; customer: { name: string; phone: string }; reference?: string }) {
    if (!key || !/^[\w-]{16,64}$/.test(key)) return fail(400, 'idempotency_key', 'Falta el encabezado Idempotency-Key');
    const requestHash = sha(JSON.stringify([b.professionalId, b.serviceId, new Date(b.startsAt).toISOString(), b.customer.phone]));
    const done = async () => {
      const prev = await this.db.ecoBooking.findUnique({ where: { connectionId_idempotencyKey: { connectionId: c.id, idempotencyKey: key } }, include: { appointment: true } }); if (!prev) return null;
      if (!prev.appointment) return fail(409, 'voided', 'Ese pedido se anuló');
      if (prev.requestHash !== requestHash) return fail(409, 'idempotency_mismatch', 'Esa clave ya se usó para otro turno');
      return { ...this.view(prev.appointment), repeated: true };
    };
    const before = await done(); if (before) return before;
    if (!(await this.db.professional.findFirst({ where: { id: b.professionalId, organizationId: c.organizationId, active: true } }))) return fail(404, 'not_offered', 'Ese profesional ya no atiende en Turnos');
    try {
      const r = await this.appts.book(c.organization, { serviceId: b.serviceId, professionalId: b.professionalId, startsAt: b.startsAt, name: b.customer.name, phone: b.customer.phone, notes: `Tomado en ${c.partnerOrgName}. Paciente: ${b.customer.name}`.slice(0, 300), eco: { connectionId: c.id, idempotencyKey: key, requestHash } }, `eco:${c.id}`);
      const a = await this.db.appointment.findUniqueOrThrow({ where: { id: r.id }, include: { service: true } });
      return { ...this.view(a), paymentUrl: r.paymentUrl ?? null, depositCents: r.paymentUrl ? a.service.depositCents : null };
    } catch (e: any) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') { const again = await done(); if (again) return again; }   // el mismo pedido llegó dos veces a la vez
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') return fail(404, 'not_offered', 'Ese servicio ya no se ofrece en Turnos');
      if (e instanceof ConflictException) { const again = await done(); return again ?? fail(409, 'slot_taken', e.message); }
      if (e instanceof ForbiddenException) return fail(403, 'plan_limit', e.message);
      throw e;
    }
  }
  /** Para cuando la otra app no supo si la reserva llegó: cancela la que se haya hecho con esa clave y, si todavía no llegó, impide que se haga después. */
  async void(c: EcoConnection, key: string) {
    if (!/^[\w-]{16,64}$/.test(key)) return fail(400, 'idempotency_key', 'La clave no es válida');
    await this.db.ecoBooking.createMany({ data: { connectionId: c.id, idempotencyKey: key, requestHash: 'void' }, skipDuplicates: true });
    const row = await this.db.ecoBooking.findUniqueOrThrow({ where: { connectionId_idempotencyKey: { connectionId: c.id, idempotencyKey: key } } });
    return row.appointmentId ? this.cancel(c, row.appointmentId, 'La reserva no se completó') : { status: 'VOIDED' };
  }
  async get(c: EcoConnection, id: string) { return this.view(await this.mine(c, id)); }
  async cancel(c: EcoConnection, id: string, reason?: string) {
    const a = await this.mine(c, id); if (!LIVE.includes(a.status)) return this.view(a);   // ya estaba cerrado: repetir el pedido no es un error
    try { await this.appts.transition(c.organizationId, id, 'CANCELLED_CUSTOMER', `eco:${c.id}`, reason?.slice(0, 200)); } catch (e) { if (!(e instanceof BadRequestException)) throw e; }
    return this.view(await this.mine(c, id));
  }
  async reschedule(c: EcoConnection, id: string, startsAt: string) {
    const a = await this.mine(c, id), to = new Date(startsAt); if (a.startsAt.getTime() === to.getTime()) return this.view(a);
    if (!LIVE.includes(a.status)) return fail(409, 'closed', 'Ese turno ya no se puede cambiar');
    try { await this.appts.reschedule(c.organizationId, id, startsAt, `eco:${c.id}`); } catch (e) { if (e instanceof ConflictException) return fail(409, 'slot_taken', e.message); throw e; }
    return this.view(await this.mine(c, id));
  }
  /** La otra app avisa cómo terminó el turno. Sólo desde «confirmado», como en el panel. */
  async outcome(c: EcoConnection, id: string, status: 'COMPLETED' | 'NO_SHOW') {
    const a = await this.mine(c, id); if (a.status !== 'CONFIRMED') return this.view(a);
    await this.appts.transition(c.organizationId, id, status, `eco:${c.id}`); return this.view(await this.mine(c, id));
  }
  /** Novedades de los turnos que pidió el ecosistema. Puede repetir: quien las recibe las distingue por `eventId`. */
  async changes(c: EcoConnection, after: string, limit: number) {
    const at = new Date(after); if (Number.isNaN(at.getTime())) return fail(400, 'bad_date', 'La fecha no es válida');
    const rows = await this.db.appointmentEvent.findMany({ where: { at: { gte: at }, appointment: { organizationId: c.organizationId, createdBy: { startsWith: 'eco:' } } }, orderBy: [{ at: 'asc' }, { id: 'asc' }], take: limit, include: { appointment: true } });
    return { items: rows.map((e) => ({ eventId: e.id, at: e.at, byPartner: e.actor.startsWith('eco:'), appointment: this.view(e.appointment) })), more: rows.length === limit };
  }

  // ——— Avisos
  async touch(orgId: string) { await this.db.ecoConnection.updateMany({ where: { organizationId: orgId, status: 'ACTIVE' }, data: { touchedAt: new Date() } }); }
  /** Avisa que hubo cambios, sin datos: la otra app los viene a buscar con su clave. Si no contesta, reintenta cada vez más espaciado. */
  async relay() {
    const now = new Date(), due = await this.db.ecoConnection.findMany({ where: { status: 'ACTIVE', nextPingAt: { lte: now } }, take: 100 });
    for (const c of due) {
      const last = await this.db.appointmentEvent.findFirst({ where: { appointment: { organizationId: c.organizationId } }, orderBy: { at: 'desc' }, select: { at: true } });
      const news = new Date(Math.max(c.touchedAt.getTime(), last?.at.getTime() ?? 0)); if (c.pingedAt && news <= c.pingedAt) continue;
      // Un reclamo corto: dos procesos no avisan lo mismo a la vez.
      const claim = await this.db.ecoConnection.updateMany({ where: { id: c.id, nextPingAt: c.nextPingAt }, data: { nextPingAt: new Date(Date.now() + 20_000) } }); if (!claim.count) continue;
      const id = randomUUID(), ts = String(Math.floor(Date.now() / 1000)), body = JSON.stringify({ type: 'changes' });
      let error: string | null = null;
      try {
        const r = await fetch(c.callbackUrl, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000), headers: { 'content-type': 'application/json', 'x-eco-timestamp': ts, 'x-eco-id': id, 'x-eco-signature': signEco(decrypt(c.signingSecret), ts, id, body) }, body });
        if (!r.ok) error = `La App Hospital respondió ${r.status}`;
      } catch (e: any) { error = `La App Hospital no respondió (${String(e.cause?.code ?? e.name ?? 'error')})`; }
      await this.db.ecoConnection.update({ where: { id: c.id }, data: error ? { lastError: error, pingAttempts: { increment: 1 }, nextPingAt: new Date(Date.now() + Math.min(30 * 60_000, 2 ** c.pingAttempts * 5_000)) } : { lastError: null, pingAttempts: 0, pingedAt: news, nextPingAt: new Date() } });
    }
  }
}
