/** Conexión con otras apps del ecosistema. Requiere PostgreSQL y Redis, igual que bookings.int-spec. */
process.env.ECOSYSTEM_HUB_URL = 'http://127.0.0.1:4790';
import '../../src/env';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { createServer, Server } from 'http';
import request from 'supertest';
import { DateTime } from 'luxon';
import * as bcrypt from 'bcryptjs';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/common/prisma.service';
import { signEco } from '../../src/ecosystem/ecosystem.service';

let app: INestApplication, db: PrismaService, hub: Server, pings: { headers: any; body: string }[] = [], hubStatus = 200;
const TZ = 'America/Argentina/Buenos_Aires', rnd = () => Math.random().toString(36).slice(2, 10), http = () => request(app.getHttpServer()), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const monday = () => { let d = DateTime.now().setZone(TZ).plus({ days: 2 }); while (d.weekday !== 1) d = d.plus({ days: 1 }); return d.toISODate()!; };
async function mkBiz(mode: 'AUTO' | 'MANUAL' = 'AUTO') {
  const slug = 'eco-' + rnd(), email = `${slug}@test.com`, org = await db.organization.create({ data: { name: slug, slug, confirmMode: mode } }), user = await db.user.create({ data: { email, passwordHash: await bcrypt.hash('una-clave-larga-1', 4) } });
  await db.membership.create({ data: { userId: user.id, organizationId: org.id, role: 'OWNER' } }); const pro = await db.professional.create({ data: { organizationId: org.id, name: 'Profesional' } });
  for (const weekday of [1, 2, 3, 4, 5]) await db.businessHour.create({ data: { organizationId: org.id, weekday, startMin: 540, endMin: 720 } });
  const svc = await db.service.create({ data: { organizationId: org.id, name: 'Consulta', durationMin: 60 } }), { JwtService } = await import('@nestjs/jwt');
  return { org: org.id, pro: pro.id, svc: svc.id, slug, auth: { Authorization: `Bearer ${await app.get(JwtService, { strict: false }).signAsync({ sub: user.id })}` } };
}
const callbackUrl = 'http://127.0.0.1:4790/api/v1/ecosystem/hooks/x';
async function connect(b: { org: string; auth: any }) {
  const code = (await http().post(`/orgs/${b.org}/ecosystem/code`).set(b.auth).expect(201)).body.code as string;
  const r = await http().post('/ecosystem/v1/connect').send({ code, partner: 'hilo', organization: { id: 'org-1', name: 'Clínica de prueba' }, callbackUrl }).expect(201);
  return { code, key: r.body.apiKey as string, secret: r.body.signingSecret as string, eco: { Authorization: `Bearer ${r.body.apiKey}` }, body: r.body };
}
const slots = async (b: any, eco: any) => (await http().get(`/ecosystem/v1/availability?professionalId=${b.pro}&serviceId=${b.svc}&from=${monday()}&days=1`).set(eco).expect(200)).body.slots as { startsAt: string; endsAt: string }[];
const book = (b: any, eco: any, startsAt: string, key = 'clave-' + rnd() + rnd() + rnd(), customer = { name: 'Ana Pérez', phone: '+54 11 5555 1234' }) => http().post('/ecosystem/v1/appointments').set(eco).set('Idempotency-Key', key).send({ professionalId: b.pro, serviceId: b.svc, startsAt, customer });

beforeAll(async () => {
  hub = createServer((q, s) => { let body = ''; q.on('data', (d) => (body += d)); q.on('end', () => { if (q.method === 'POST') pings.push({ headers: q.headers, body }); s.statusCode = hubStatus; s.setHeader('content-type', 'application/json'); s.end(q.method === 'GET' ? JSON.stringify({ apps: [{ key: 'hilo', name: 'App Hospital' }] }) : '{}'); }); }).listen(4790);
  const m = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = m.createNestApplication(); app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })); await app.init(); db = app.get(PrismaService);
});
// Cada prueba arranca con los límites por minuto en cero.
beforeEach(() => { const t = app.get(ThrottlerStorage, { strict: false }) as any; t.storage.clear(); t.hitExpirations?.clear(); });
afterAll(async () => { await app.close(); hub.close(); });

describe('ecosistema', () => {
  it('se conecta con un código de un solo uso y cada clave ve sólo su negocio', async () => {
    const a = await mkBiz(), b = await mkBiz(), ca = await connect(a), cb = await connect(b);
    await http().post('/ecosystem/v1/connect').send({ code: ca.code, partner: 'hilo', organization: { id: 'x', name: 'Otra' }, callbackUrl }).expect(404);
    const code = (await http().post(`/orgs/${a.org}/ecosystem/code`).set(a.auth).expect(201)).body.code;
    await http().post('/ecosystem/v1/connect').send({ code, partner: 'hilo', organization: { id: 'x', name: 'Otra' }, callbackUrl: 'http://169.254.169.254/latest' }).expect(400);
    await db.ecoLinkCode.updateMany({ where: { organizationId: a.org }, data: { expiresAt: new Date(0) } });
    await http().post('/ecosystem/v1/connect').send({ code, partner: 'hilo', organization: { id: 'x', name: 'Otra' }, callbackUrl }).expect(404);
    await http().post(`/orgs/${b.org}/ecosystem/code`).set(a.auth).expect(403); await http().get('/ecosystem/v1/status').expect(401); await http().get('/ecosystem/v1/status').set({ Authorization: 'Bearer eco_tur_inventada_inventada_inventada' }).expect(401);
    const status = (await http().get('/ecosystem/v1/status').set(ca.eco).expect(200)).body; expect(status.organization.id).toBe(a.org); expect(status.links.length).toBeGreaterThan(3); for (const l of status.links) expect(l.url).toContain('/admin?seccion=');
    await http().get(`/ecosystem/v1/availability?professionalId=${b.pro}&serviceId=${b.svc}&from=${monday()}&days=1`).set(ca.eco).expect(404);
    const s = await slots(b, cb.eco), r = await book(b, cb.eco, s[0].startsAt).expect(200); await http().get(`/ecosystem/v1/appointments/${r.body.id}`).set(ca.eco).expect(404); await http().post(`/ecosystem/v1/appointments/${r.body.id}/cancel`).set(ca.eco).send({}).expect(404);
    const row = await db.ecoConnection.findFirstOrThrow({ where: { organizationId: a.org, status: 'ACTIVE' } }); expect(JSON.stringify(row)).not.toContain(ca.key); expect(JSON.stringify(row)).not.toContain(ca.secret);
    expect((await http().get(`/orgs/${a.org}/ecosystem`).set(a.auth).expect(200)).body.connections).toMatchObject([{ partner: 'hilo', partnerOrgName: 'Clínica de prueba' }]);
    await http().delete(`/orgs/${a.org}/ecosystem/${row.id}`).set(a.auth).expect(200); await http().get('/ecosystem/v1/status').set(ca.eco).expect(401);
  });
  it('muestra los mismos horarios que la página pública y reserva una sola vez aunque el pedido se repita', async () => {
    const b = await mkBiz(), c = await connect(b), s = await slots(b, c.eco), pub = (await http().get(`/public/${b.slug}/slots?serviceId=${b.svc}&date=${monday()}`).expect(200)).body.map((x: any) => x.time);
    expect(s.map((x) => x.startsAt)).toEqual(pub); expect(new Date(s[0].endsAt).getTime() - new Date(s[0].startsAt).getTime()).toBe(3_600_000);
    const key = 'misma-clave-' + rnd() + rnd(), many = await Promise.all(Array.from({ length: 8 }, () => book(b, c.eco, s[0].startsAt, key)));
    expect(many.map((r) => r.status)).toEqual(Array(8).fill(200)); expect(new Set(many.map((r) => r.body.id)).size).toBe(1); expect(many[0].body.status).toBe('CONFIRMED');
    await book(b, c.eco, s[1].startsAt, key).expect(409); await http().post('/ecosystem/v1/appointments').set(c.eco).send({ professionalId: b.pro, serviceId: b.svc, startsAt: s[0].startsAt, customer: { name: 'Ana', phone: '1155551234' } }).expect(400);
    expect((await slots(b, c.eco)).map((x) => x.startsAt)).not.toContain(s[0].startsAt); expect((await book(b, c.eco, s[0].startsAt)).body.error.code).toBe('slot_taken');
  });
  it('un pedido anulado no deja turno, haya llegado antes o llegue después', async () => {
    const b = await mkBiz(), c = await connect(b), s = await slots(b, c.eco), k1 = 'llego-antes-' + rnd() + rnd(), k2 = 'llega-despues-' + rnd() + rnd(), r = await book(b, c.eco, s[0].startsAt, k1).expect(200);
    expect((await http().post(`/ecosystem/v1/bookings/${k1}/void`).set(c.eco).expect(200)).body).toMatchObject({ id: r.body.id, status: 'CANCELLED_CUSTOMER' }); await http().post(`/ecosystem/v1/bookings/${k1}/void`).set(c.eco).expect(200);
    expect((await http().post(`/ecosystem/v1/bookings/${k2}/void`).set(c.eco).expect(200)).body.status).toBe('VOIDED'); expect((await book(b, c.eco, s[0].startsAt, k2)).body.error.code).toBe('voided'); expect(await db.appointment.count({ where: { organizationId: b.org, status: 'CONFIRMED' } })).toBe(0);
    for (let i = 0; i < 4; i++) { const k = 'carrera-' + i + '-' + rnd() + rnd(); await Promise.all([book(b, c.eco, s[1].startsAt, k), http().post(`/ecosystem/v1/bookings/${k}/void`).set(c.eco)]); }
    await wait(200); expect(await db.appointment.count({ where: { organizationId: b.org, status: 'CONFIRMED' } })).toBe(0);
  });
  it('veinte pedidos distintos al mismo horario: gana uno solo', async () => {
    const b = await mkBiz(), c = await connect(b), s = await slots(b, c.eco), r = await Promise.all(Array.from({ length: 20 }, (_, i) => book(b, c.eco, s[0].startsAt, undefined, { name: 'Persona ' + i, phone: '11555560' + (10 + i) })));
    expect(r.filter((x) => x.status === 200)).toHaveLength(1); expect(r.filter((x) => x.status === 409)).toHaveLength(19);
  });
  it('no pisa a un cliente que ya existe con ese teléfono ni le manda avisos repetidos', async () => {
    const b = await mkBiz('MANUAL'), c = await connect(b), s = await slots(b, c.eco); await db.customer.create({ data: { organizationId: b.org, name: 'Juan Pérez', phone: '+54 11 5555 1234', email: 'juan@test.com' } });
    const r = await book(b, c.eco, s[0].startsAt).expect(200); expect(r.body.status).toBe('PENDING'); expect((await db.customer.findFirstOrThrow({ where: { organizationId: b.org } })).name).toBe('Juan Pérez');
    expect((await db.appointment.findUniqueOrThrow({ where: { id: r.body.id } })).customerNotes).toContain('Paciente: Ana Pérez'); expect((await db.notificationJob.findMany({ where: { appointmentId: r.body.id } })).map((j) => j.idempotencyKey.split(':')[2])).toEqual(['OWNER']);
    await http().post(`/orgs/${b.org}/appointments/${r.body.id}/status`).set(b.auth).send({ status: 'CONFIRMED' }).expect(201); expect(await db.notificationJob.count({ where: { appointmentId: r.body.id } })).toBe(1);
  });
  it('cambia y cancela en los dos sentidos, y repetir no es un error', async () => {
    const b = await mkBiz(), c = await connect(b), s = await slots(b, c.eco), r = await book(b, c.eco, s[0].startsAt).expect(200), p = `/ecosystem/v1/appointments/${r.body.id}`, start = new Date(Date.now() - 60_000).toISOString();
    expect((await http().post(`${p}/reschedule`).set(c.eco).send({ startsAt: s.at(-1)!.startsAt }).expect(200)).body.startsAt).toBe(s.at(-1)!.startsAt); await http().post(`${p}/reschedule`).set(c.eco).send({ startsAt: s.at(-1)!.startsAt }).expect(200);
    const other = await book(b, c.eco, s[0].startsAt).expect(200); await http().post(`${p}/reschedule`).set(c.eco).send({ startsAt: s[0].startsAt }).expect(409);
    await http().post(`/orgs/${b.org}/appointments/${other.body.id}/status`).set(b.auth).send({ status: 'CANCELLED_BUSINESS', reason: 'Licencia' }).expect(201);
    const ch = (await http().get(`/ecosystem/v1/changes?after=${encodeURIComponent(start)}`).set(c.eco).expect(200)).body.items; expect(ch.at(-1)).toMatchObject({ byPartner: false, appointment: { id: other.body.id, status: 'CANCELLED_BUSINESS', reason: 'Licencia' } }); expect(JSON.stringify(ch)).not.toMatch(/Ana|5555/);
    expect((await http().post(`${p}/cancel`).set(c.eco).send({ reason: 'No puedo' }).expect(200)).body.status).toBe('CANCELLED_CUSTOMER'); expect((await http().post(`${p}/cancel`).set(c.eco).send({}).expect(200)).body.status).toBe('CANCELLED_CUSTOMER'); await http().post(`${p}/reschedule`).set(c.eco).send({ startsAt: s[1].startsAt }).expect(409);
  });
  it('avisa firmado y sin datos cuando cambia la agenda, y reintenta si la otra app no contesta', async () => {
    const b = await mkBiz(), c = await connect(b); await wait(3500); pings = []; hubStatus = 500;
    await http().post(`/orgs/${b.org}/blocks`).set(b.auth).send({ startsAt: `${monday()}T12:00:00Z`, endsAt: `${monday()}T14:00:00Z` }).expect(201); await wait(4000); expect(pings.length).toBeGreaterThan(0);
    const g = pings[0]; expect(g.body).toBe('{"type":"changes"}'); expect(g.headers['x-eco-signature']).toBe(signEco(c.secret, g.headers['x-eco-timestamp'], g.headers['x-eco-id'], g.body));
    expect((await http().get(`/orgs/${b.org}/ecosystem`).set(b.auth)).body.connections[0].problem).toContain('500'); hubStatus = 200; await wait(9000); expect((await http().get(`/orgs/${b.org}/ecosystem`).set(b.auth)).body).toMatchObject({ connections: [{ problem: null }], apps: [{ key: 'hilo' }] });
    const n = pings.length; await wait(3500); expect(pings.length).toBe(n);
  }, 40_000);
});
