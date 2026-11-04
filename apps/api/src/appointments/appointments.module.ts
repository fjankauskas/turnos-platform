import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { Module } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsEmail, IsISO8601, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { PrismaService } from '../common/prisma.service';
import { AvailabilityModule } from '../availability/availability.module';
import { AvailabilityService } from '../availability/availability.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { AppointmentsService } from './appointments.service';
import { IntegrationsModule } from '../integrations/integrations.module';
import { verifyCaptcha } from '../common/captcha';
import { planOf } from '../common/plans';

class BookDto {
  @IsUUID() serviceId: string; @IsOptional() @IsUUID() professionalId?: string; @IsISO8601() startsAt: string;
  @IsString() @MinLength(2) @MaxLength(80) name: string; @Matches(/^[0-9+() -]{8,20}$/) phone: string;
  @IsOptional() @IsEmail() email?: string; @IsOptional() @IsString() @MaxLength(300) notes?: string; @IsOptional() @IsBoolean() consentWhatsapp?: boolean; @IsOptional() @IsString() captcha?: string;
}
class WaitDto { @IsUUID() serviceId: string; @IsISO8601() date: string; @IsString() @MinLength(2) name: string; @Matches(/^[0-9+() -]{8,20}$/) phone: string; @IsOptional() @IsString() captcha?: string }
class ResDto { @IsISO8601() startsAt: string }

/** API pública: nunca devuelve datos personales de otros clientes. */
@Controller('public')
export class PublicController {
  constructor(private db: PrismaService, private av: AvailabilityService, private appts: AppointmentsService) {}
  private async org(slug: string) {
    const o = await this.db.organization.findUnique({ where: { slug } });
    if (!o || o.suspended) throw new NotFoundException(); return o;
  }
  @Get('manage/:token') manage(@Param('token') t: string) { return this.appts.view(t); }
  @Post('manage/:token/pay') @Throttle({ default: { limit: 10, ttl: 60_000 } }) pay(@Param('token') t: string) { return this.appts.payLink(t); }
  @Post('manage/:token/reschedule') @Throttle({ default: { limit: 10, ttl: 60_000 } }) resched(@Param('token') t: string, @Body() b: ResDto) { return this.appts.rescheduleByToken(t, b.startsAt).then((a) => ({ status: a.status, startsAt: a.startsAt })); }
  @Post(':slug/waitlist') @Throttle({ default: { limit: 5, ttl: 60_000 } }) async wait(@Param('slug') slug: string, @Body() b: WaitDto) {
    await verifyCaptcha(b.captcha); const o = await this.org(slug);
    await this.db.service.findFirstOrThrow({ where: { id: b.serviceId, organizationId: o.id } });
    await this.db.waitlistEntry.create({ data: { organizationId: o.id, serviceId: b.serviceId, date: new Date(b.date), name: b.name, phone: b.phone } }); return { ok: true };
  }
  @Post('manage/:token/cancel') @Throttle({ default: { limit: 10, ttl: 60_000 } }) cancel(@Param('token') t: string) { return this.appts.cancelByToken(t).then((a) => ({ status: a.status })); }

  @Get(':slug') async info(@Param('slug') slug: string) {
    const o = await this.org(slug);
    const [svcs, pros, hours] = await Promise.all([
      this.db.service.findMany({ where: { organizationId: o.id, active: true }, select: { id: true, name: true, durationMin: true, priceCents: true, depositCents: true } }),
      this.db.professional.findMany({ where: { organizationId: o.id, active: true }, select: { id: true, name: true, photoUrl: true, services: { select: { serviceId: true } } } }),
      this.db.businessHour.findMany({ where: { organizationId: o.id }, select: { professionalId: true } })]);
    // Un servicio solo se muestra si hay un profesional que lo ofrece y con horarios (propios o generales) cargados.
    const general = hours.some((h) => !h.professionalId);
    const withHours = pros.filter((p) => general || hours.some((h) => h.professionalId === p.id));
    const services = svcs.filter((s) => withHours.some((p) => !p.services.length || p.services.some((x) => x.serviceId === s.id)));
    const professionals = withHours.map((p) => ({ id: p.id, name: p.name, photoUrl: p.photoUrl, serviceIds: p.services.map((x) => x.serviceId) })); // serviceIds vacío = ofrece todos
    const profile = { logoUrl: o.logoUrl, coverUrls: o.coverUrls, reelUrls: o.reelUrls, contactPhone: o.contactPhone, address: o.address, instagramUrl: o.instagramUrl, websiteUrl: o.websiteUrl, googleMapsUrl: o.googleMapsUrl,
      hasReviews: !!(o.googlePlaceId && process.env.GOOGLE_PLACES_API_KEY) || (Array.isArray(o.reviews) && o.reviews.length > 0) };
    return { name: o.name, description: o.description, timezone: o.timezone, confirmMode: o.confirmMode, services, professionals, profile,
      notify: { email: o.notifyEmail, whatsapp: o.notifyWhatsapp && planOf(o.plan).whatsapp } };
  }
  /** Reseñas: en vivo desde Google Places (no se guardan, lo exigen sus términos) o las cargadas a mano por el negocio. */
  @Get(':slug/reviews') async reviews(@Param('slug') slug: string) {
    const o = await this.org(slug); const key = process.env.GOOGLE_PLACES_API_KEY;
    if (o.googlePlaceId && key) {
      try {
        const r = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(o.googlePlaceId)}`, { headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'rating,userRatingCount,reviews,googleMapsUri' } });
        if (r.ok) { const p: any = await r.json(); return { source: 'google', rating: p.rating, count: p.userRatingCount, url: p.googleMapsUri ?? o.googleMapsUrl,
          items: (p.reviews ?? []).slice(0, 8).map((x: any) => ({ author: x.authorAttribution?.displayName ?? 'Usuario de Google', rating: x.rating, text: x.text?.text ?? x.originalText?.text ?? '', when: x.relativePublishTimeDescription })) }; }
      } catch { /* si Google falla se muestran las manuales */ }
    }
    return { source: 'manual', url: o.googleMapsUrl, items: Array.isArray(o.reviews) ? o.reviews : [] };
  }
  @Get(':slug/agenda') async agenda(@Param('slug') slug: string, @Query('serviceId') s: string, @Query('from') from: string, @Query('professionalId') p?: string, @Query('next') next?: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from ?? '') || !s) throw new BadRequestException('Parámetros inválidos');
    return this.av.range((await this.org(slug)).id, s, from, 7, p || undefined, next === '1');
  }
  @Get(':slug/slots') async slots(@Param('slug') slug: string, @Query('serviceId') s: string, @Query('date') d: string, @Query('professionalId') p?: string) {
    return this.av.slots((await this.org(slug)).id, s, d, p);
  }
  @Post(':slug/appointments') @Throttle({ default: { limit: 10, ttl: 60_000 } }) async book(@Param('slug') slug: string, @Body() b: BookDto) {
    await verifyCaptcha(b.captcha);
    const { captcha, ...dto } = b;
    return this.appts.book(await this.org(slug), dto);
  }
}

@Module({ imports: [AvailabilityModule, NotificationsModule, IntegrationsModule], controllers: [PublicController], providers: [AppointmentsService], exports: [AppointmentsService] })
export class AppointmentsModule {}
