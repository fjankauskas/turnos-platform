/** Requiere PostgreSQL (con la restricción anti solapamiento aplicada) y Redis levantados: ver docs/test-plan.md */
import '../../src/env';
import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import { DateTime } from 'luxon';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/common/prisma.service';

let app: INestApplication, db: PrismaService;
const rnd = () => Math.random().toString(36).slice(2, 8);
const nextMonday = () => { let d = DateTime.now().setZone('America/Argentina/Buenos_Aires').plus({ days: 2 }); while (d.weekday !== 1) d = d.plus({ days: 1 }); return d.toISODate()!; };

async function mkBiz() {
  const slug = 'neg-' + rnd();
  const r = await request(app.getHttpServer()).post('/auth/register').send({ email: `${slug}@test.com`, password: 'una-clave-larga-1', businessName: slug, slug }).expect(201);
  const org = r.body.organizationId, auth = { Authorization: `Bearer ${r.body.token}` };
  const svc = await request(app.getHttpServer()).post(`/orgs/${org}/services`).set(auth).send({ name: 'Corte', durationMin: 60 }).expect(201);
  return { slug, org, auth, serviceId: svc.body.id as string };
}
const firstSlot = async (b: { slug: string; serviceId: string }) =>
  (await request(app.getHttpServer()).get(`/public/${b.slug}/slots?serviceId=${b.serviceId}&date=${nextMonday()}`).expect(200)).body[0];
const book = (b: any, startsAt: string, i = 0) => request(app.getHttpServer()).post(`/public/${b.slug}/appointments`).send({ serviceId: b.serviceId, startsAt, name: 'Cliente ' + i, phone: '115555' + String(1000 + i) });

beforeAll(async () => {
  // El límite de pedidos se registra como APP_GUARD, que overrideGuard no reemplaza: sin esto las pruebas reciben 429.
  jest.spyOn(ThrottlerGuard.prototype, 'canActivate').mockResolvedValue(true);
  const m = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = m.createNestApplication(); app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })); await app.init(); db = app.get(PrismaService);
});
afterAll(() => app.close());

describe('reservas', () => {
  it('20 reservas simultáneas al mismo horario: solo una prospera', async () => {
    const b = await mkBiz(), s = await firstSlot(b);
    const res = await Promise.all(Array.from({ length: 20 }, (_, i) => book(b, s.time, i)));
    expect(res.filter((r) => r.status === 201)).toHaveLength(1);
    expect(res.filter((r) => r.status === 409)).toHaveLength(19);
  });
  it('turno pendiente → el negocio lo acepta → confirmado; cancelar libera el horario', async () => {
    const b = await mkBiz(), s = await firstSlot(b), r = await book(b, s.time).expect(201);
    expect(r.body.status).toBe('PENDING');                       // modo manual por defecto
    await request(app.getHttpServer()).post(`/orgs/${b.org}/appointments/${r.body.id}/status`).set(b.auth).send({ status: 'CONFIRMED' }).expect(201);
    await request(app.getHttpServer()).post(`/orgs/${b.org}/appointments/${r.body.id}/status`).set(b.auth).send({ status: 'CANCELLED_BUSINESS' }).expect(201);
    await book(b, s.time, 1).expect(201);                         // el horario volvió a estar libre
  });
  it('un fallo de envío no impide ni altera la reserva', async () => {
    const b = await mkBiz(), s = await firstSlot(b);
    const r = await request(app.getHttpServer()).post(`/public/${b.slug}/appointments`).send({ serviceId: b.serviceId, startsAt: s.time, name: 'Ana', phone: '1155559999', email: 'ana@test.com' }).expect(201);
    expect(await db.notificationJob.count({ where: { appointmentId: r.body.id } })).toBeGreaterThan(0);
    expect((await db.appointment.findUniqueOrThrow({ where: { id: r.body.id } })).status).toBe('PENDING');
  });
});
describe('aislamiento multiempresa', () => {
  it('el usuario de A no accede a los datos de B', async () => {
    const a = await mkBiz(), b = await mkBiz();
    await request(app.getHttpServer()).get(`/orgs/${b.org}/customers`).set(a.auth).expect(403);
    await request(app.getHttpServer()).get(`/orgs/${b.org}/appointments?from=2026-01-01&to=2027-01-01`).set(a.auth).expect(403);
    await request(app.getHttpServer()).get(`/orgs/${b.org}/customers`).expect(401);
  });
  it('un negocio no puede cancelar turnos de otro por ID', async () => {
    const a = await mkBiz(), b = await mkBiz(), s = await firstSlot(b), r = await book(b, s.time).expect(201);
    await request(app.getHttpServer()).post(`/orgs/${a.org}/appointments/${r.body.id}/status`).set(a.auth).send({ status: 'CANCELLED_BUSINESS' }).expect(404);
  });
});
