import { NotFoundException, BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import { MaxLength, IsArray, IsEnum, IsInt, IsOptional, IsString, Min, MinLength } from 'class-validator';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { sendEmail, sendWhatsApp } from '../notifications/providers';
import { PrismaService } from '../common/prisma.service';
import { OrgGuard, Roles } from '../auth/org.guard';
import { GcalService, MpClient } from '../integrations/integrations.module';
import { planOf } from '../common/plans';
import { cleanUrl } from '../common/media';

class MpDto { @IsString() @MinLength(20) accessToken: string }
class ProPatch { @IsOptional() @IsString() @MaxLength(500) photoUrl?: string; @IsOptional() @IsString() @MinLength(2) name?: string; @IsOptional() @IsArray() serviceIds?: string[] }
class TestDto { @IsEnum(['EMAIL', 'WHATSAPP']) channel: 'EMAIL' | 'WHATSAPP' }
class PlanDto { @IsEnum(['PRO', 'PREMIUM']) plan: 'PRO' | 'PREMIUM' }
class ServicePatch { @IsOptional() @IsString() name?: string; @IsOptional() @IsInt() @Min(5) durationMin?: number; @IsOptional() @IsInt() @Min(0) priceCents?: number; @IsOptional() @IsInt() @Min(0) depositCents?: number }

/** Lecturas y ajustes que usa el panel: negocio, horarios, bloqueos, integraciones y plan. */
@Controller('orgs/:orgId') @UseGuards(OrgGuard)
export class ExtraController {
  constructor(private db: PrismaService, private mp: MpClient, private g: GcalService) {}
  @Get() async org(@Param('orgId') o: string, @Req() r: any) {
    const { id, name, slug, description, timezone, confirmMode, holdMinutes, minNoticeMinutes, notifyEmail, notifyWhatsapp, plan, logoUrl, coverUrls, reelUrls, contactPhone, address, instagramUrl, websiteUrl, googleMapsUrl, googlePlaceId, reviews } = r.org;
    const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
    const [pros, services, appts] = await Promise.all([this.db.professional.count({ where: { organizationId: o, active: true } }), this.db.service.count({ where: { organizationId: o, active: true } }), this.db.appointment.count({ where: { organizationId: o, createdAt: { gte: monthStart } } })]);
    const p = planOf(plan);
    return { id, name, slug, description, timezone, confirmMode, holdMinutes, minNoticeMinutes, notifyEmail, notifyWhatsapp, plan, logoUrl, coverUrls, reelUrls, contactPhone, address, instagramUrl, websiteUrl, googleMapsUrl, googlePlaceId, reviews, role: r.user.role,
      limits: { pros: p.pros, services: p.services, appts: p.monthlyAppts }, usage: { pros, services, appts },
      features: { whatsapp: p.whatsapp, payments: p.payments, gcal: p.gcal },
      channels: { email: !!process.env.SMTP_HOST, whatsapp: !!(process.env.WA_PHONE_NUMBER_ID && process.env.WA_ACCESS_TOKEN) } };
  }
  /** Marca de la última modificación de los turnos + pendientes: el panel la consulta cada pocos segundos y solo recarga si cambió. */
  @Get('pulse') @SkipThrottle() async pulse(@Param('orgId') o: string) {
    const [agg, pending] = await Promise.all([
      this.db.appointment.aggregate({ where: { organizationId: o }, _max: { updatedAt: true } }),
      this.db.appointment.count({ where: { organizationId: o, status: 'PENDING', startsAt: { gte: new Date(Date.now() - 864e5) } } })]);
    return { v: agg._max.updatedAt?.toISOString() ?? null, pending };
  }
  /** Envía un aviso de prueba al propio dueño para verificar la configuración (correo de su cuenta / WhatsApp del negocio). */
  @Post('notifications/test') @Roles('OWNER', 'ADMIN') @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async testNotif(@Body() b: TestDto, @Req() r: any) {
    try {
      if (b.channel === 'EMAIL') { const u = await this.db.user.findUniqueOrThrow({ where: { id: r.user.id } }); await sendEmail(u.email, 'Aviso de prueba', `Este es un aviso de prueba de ${r.org.name}. Si lo recibiste, el correo está bien configurado.`); return { ok: true, to: u.email }; }
      if (!planOf(r.org.plan).whatsapp) throw new Error('Tu plan no incluye WhatsApp');
      if (!r.org.contactPhone) throw new Error('Cargá el WhatsApp del negocio en Ajustes → Perfil público para recibir la prueba');
      await sendWhatsApp(r.org.contactPhone, ['Prueba', 'Aviso de prueba', 'hoy', process.env.APP_URL ?? '']); return { ok: true, to: r.org.contactPhone };
    } catch (e: any) { throw new BadRequestException(e.message); }
  }
  @Get('hours') hours(@Param('orgId') o: string) { return this.db.businessHour.findMany({ where: { organizationId: o }, orderBy: [{ weekday: 'asc' }, { startMin: 'asc' }] }); }
  @Get('blocks') blocks(@Param('orgId') o: string) { return this.db.availabilityException.findMany({ where: { organizationId: o, endsAt: { gt: new Date() } }, orderBy: { startsAt: 'asc' } }); }
  @Patch('services/:id') @Roles('OWNER', 'ADMIN') patchService(@Param('orgId') o: string, @Param('id') id: string, @Body() b: ServicePatch) { return this.db.service.updateMany({ where: { id, organizationId: o }, data: b }); }
  @Patch('professionals/:id') @Roles('OWNER', 'ADMIN') async patchPro(@Param('orgId') o: string, @Param('id') id: string, @Body() b: ProPatch) {
    if (!(await this.db.professional.findFirst({ where: { id, organizationId: o } }))) throw new NotFoundException();
    const valid = b.serviceIds ? await this.db.service.findMany({ where: { organizationId: o, id: { in: b.serviceIds } }, select: { id: true } }) : null;
    await this.db.$transaction([this.db.professional.update({ where: { id }, data: { ...(b.name ? { name: b.name } : {}), ...(b.photoUrl !== undefined ? { photoUrl: cleanUrl(b.photoUrl) } : {}) } }),
      ...(valid ? [this.db.professionalService.deleteMany({ where: { professionalId: id } }), this.db.professionalService.createMany({ data: valid.map((v) => ({ professionalId: id, serviceId: v.id })) })] : [])]);
    return { ok: true };
  }
  @Delete('professionals/:id') @Roles('OWNER', 'ADMIN') delPro(@Param('orgId') o: string, @Param('id') id: string) { return this.db.professional.updateMany({ where: { id, organizationId: o }, data: { active: false } }); }

  @Get('integrations') async integ(@Param('orgId') o: string) {
    const rows = await this.db.integration.findMany({ where: { organizationId: o }, select: { kind: true, status: true } });
    return { integrations: rows, subscription: await this.db.subscription.findUnique({ where: { organizationId: o } }) };
  }
  @Put('integrations/mercadopago') @Roles('OWNER') async setMp(@Param('orgId') o: string, @Body() b: MpDto, @Req() r: any) {
    if (!planOf(r.org.plan).payments) throw new ForbiddenException('Tu plan no incluye cobro de señas');
    try { await this.mp.saveToken(o, b.accessToken); } catch { throw new BadRequestException('Mercado Pago rechazó la credencial'); }
    return { ok: true };
  }
  @Get('integrations/google/connect') @Roles('OWNER') async gconnect(@Param('orgId') o: string, @Req() r: any) {
    if (!planOf(r.org.plan).gcal) throw new ForbiddenException('Tu plan no incluye Google Calendar');
    return { url: await this.g.authUrl(o) };
  }
  @Post('subscription/checkout') @Roles('OWNER') async checkout(@Param('orgId') o: string, @Body() b: PlanDto, @Req() r: any) {
    const email = (await this.db.user.findUniqueOrThrow({ where: { id: r.user.id } })).email;
    return { url: await this.mp.createPreapproval(o, b.plan, email) };
  }
}
