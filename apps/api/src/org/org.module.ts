import { ForbiddenException, BadRequestException } from '@nestjs/common';
import { planOf } from '../common/plans';
import { ExtraController } from './extra.controller';
import { DataController } from './data.controller';
import { MediaController } from './media.controller';
import { cleanUrl } from '../common/media';
import { IntegrationsModule } from '../integrations/integrations.module';
import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req, UseGuards, Module } from '@nestjs/common';
import { ApptStatus } from '@prisma/client';
import { MaxLength, IsArray, IsBoolean, IsEnum, IsISO8601, IsInt, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';
import { PrismaService } from '../common/prisma.service';
import { OrgGuard, Roles } from '../auth/org.guard';
import { AppointmentsModule } from '../appointments/appointments.module';
import { AppointmentsService } from '../appointments/appointments.service';
import { audit } from '../common/audit';

class ServiceDto { @IsString() @MinLength(2) name: string; @IsInt() @Min(5) @Max(600) durationMin: number; @IsOptional() @IsInt() @Min(0) bufferMin?: number; @IsOptional() @IsInt() @Min(0) priceCents?: number; @IsOptional() @IsInt() @Min(0) depositCents?: number; }
class ProDto { @IsOptional() @IsString() @MaxLength(500) photoUrl?: string; @IsString() @MinLength(2) name: string; @IsOptional() @IsArray() serviceIds?: string[]; }
class SettingsDto { @IsOptional() @IsString() description?: string; @IsOptional() @IsEnum(['AUTO', 'MANUAL']) confirmMode?: 'AUTO' | 'MANUAL';
  @IsOptional() @IsBoolean() notifyEmail?: boolean; @IsOptional() @IsBoolean() notifyWhatsapp?: boolean; @IsOptional() @IsInt() holdMinutes?: number; @IsOptional() @IsInt() minNoticeMinutes?: number; }
class HoursDto { @IsArray() hours: { weekday: number; startMin: number; endMin: number }[]; @IsOptional() @IsString() professionalId?: string; }
class BlockDto { @IsISO8601() startsAt: string; @IsISO8601() endsAt: string; @IsOptional() @IsString() reason?: string; @IsOptional() @IsString() professionalId?: string; }
class StatusDto { @IsEnum(ApptStatus) status: ApptStatus; @IsOptional() @IsString() reason?: string; }
class ResDto { @IsISO8601() startsAt: string; }

/** Panel privado. Toda consulta incluye organizationId: el aislamiento no depende de la interfaz. */
@Controller('orgs/:orgId') @UseGuards(OrgGuard)
export class OrgController {
  constructor(private db: PrismaService, private appts: AppointmentsService) {}
  @Get('appointments') list(@Param('orgId') o: string, @Query('from') from: string, @Query('to') to: string, @Query('status') status?: ApptStatus, @Query('q') q?: string) {
    return this.db.appointment.findMany({ where: { organizationId: o, startsAt: { gte: new Date(from), lt: new Date(to) }, ...(status ? { status } : {}),
      ...(q ? { OR: [{ customer: { name: { contains: q, mode: 'insensitive' } } }, { customer: { phone: { contains: q } } }, { serviceName: { contains: q, mode: 'insensitive' } }] } : {}) },
      include: { customer: true, professional: { select: { name: true } }, events: { orderBy: { at: 'asc' } },
        jobs: { where: { NOT: { idempotencyKey: { contains: ':OWNER:' } } }, select: { id: true, channel: true, event: true, status: true, lastError: true, sentAt: true }, orderBy: { createdAt: 'asc' } } }, orderBy: { startsAt: 'asc' } });
  }
  @Post('appointments/:id/status') setStatus(@Param('orgId') o: string, @Param('id') id: string, @Body() b: StatusDto, @Req() r: any) { return this.appts.transition(o, id, b.status, r.user.id, b.reason); }
  @Post('appointments/:id/reschedule') resched(@Param('orgId') o: string, @Param('id') id: string, @Body() b: ResDto, @Req() r: any) { return this.appts.reschedule(o, id, b.startsAt, r.user.id); }

  @Get('services') services(@Param('orgId') o: string) { return this.db.service.findMany({ where: { organizationId: o } }); }
  @Post('services') @Roles('OWNER', 'ADMIN') async addService(@Param('orgId') o: string, @Body() b: ServiceDto, @Req() r: any) {
    if ((await this.db.service.count({ where: { organizationId: o, active: true } })) >= planOf(r.org.plan).services) throw new ForbiddenException('Tu plan no permite más servicios');
    return this.db.service.create({ data: { ...b, organizationId: o } });
  }
  @Delete('services/:id') @Roles('OWNER', 'ADMIN') delService(@Param('orgId') o: string, @Param('id') id: string) { return this.db.service.updateMany({ where: { id, organizationId: o }, data: { active: false } }); }

  @Get('professionals') pros(@Param('orgId') o: string) { return this.db.professional.findMany({ where: { organizationId: o, active: true }, include: { services: true } }); }
  @Post('professionals') @Roles('OWNER', 'ADMIN') async addPro(@Param('orgId') o: string, @Body() b: ProDto, @Req() r: any) {
    if ((await this.db.professional.count({ where: { organizationId: o, active: true } })) >= planOf(r.org.plan).pros) throw new ForbiddenException('Tu plan no permite más profesionales');
    const valid = b.serviceIds?.length ? await this.db.service.findMany({ where: { organizationId: o, id: { in: b.serviceIds } }, select: { id: true } }) : [];
    return this.db.professional.create({ data: { organizationId: o, name: b.name, photoUrl: cleanUrl(b.photoUrl), services: { create: valid.map((s) => ({ serviceId: s.id })) } } });
  }
  @Put('hours') @Roles('OWNER', 'ADMIN') async hours(@Param('orgId') o: string, @Body() b: HoursDto) {
    // Reemplaza SOLO el horario del ámbito indicado: del negocio (sin professionalId) o de un profesional.
    const pid = b.professionalId ?? null;
    if (pid && !(await this.db.professional.findFirst({ where: { id: pid, organizationId: o } }))) throw new ForbiddenException();
    for (const h of b.hours) if (!(h.weekday >= 0 && h.weekday <= 6 && h.startMin >= 0 && h.endMin <= 1440 && h.startMin < h.endMin)) throw new BadRequestException('Horario inválido');
    await this.db.$transaction([this.db.businessHour.deleteMany({ where: { organizationId: o, professionalId: pid } }),
      this.db.businessHour.createMany({ data: b.hours.map((h) => ({ weekday: h.weekday, startMin: h.startMin, endMin: h.endMin, organizationId: o, professionalId: pid })) })]);
    return { ok: true };
  }
  @Post('blocks') @Roles('OWNER', 'ADMIN') block(@Param('orgId') o: string, @Body() b: BlockDto) {
    return this.db.availabilityException.create({ data: { organizationId: o, professionalId: b.professionalId, reason: b.reason, startsAt: new Date(b.startsAt), endsAt: new Date(b.endsAt) } });
  }
  @Delete('blocks/:id') @Roles('OWNER', 'ADMIN') unblock(@Param('orgId') o: string, @Param('id') id: string) { return this.db.availabilityException.deleteMany({ where: { id, organizationId: o } }); }

  @Patch('settings') @Roles('OWNER', 'ADMIN') async settings(@Param('orgId') o: string, @Body() b: SettingsDto, @Req() r: any) {
    if (b.notifyWhatsapp && !planOf(r.org.plan).whatsapp) throw new ForbiddenException('Tu plan no incluye WhatsApp');
    await audit(this.db, { organizationId: o, userId: r.user.id, action: 'org.settings', meta: b });
    return this.db.organization.update({ where: { id: o }, data: b });
  }
  @Get('customers') customers(@Param('orgId') o: string) { return this.db.customer.findMany({ where: { organizationId: o }, orderBy: { createdAt: 'desc' }, take: 200 }); }
  @Get('notifications/failed') failed(@Param('orgId') o: string) { return this.db.notificationJob.findMany({ where: { organizationId: o, status: 'FAILED' }, take: 50 }); }
  @Post('notifications/:id/retry') @Roles('OWNER', 'ADMIN') retry(@Param('orgId') o: string, @Param('id') id: string) {
    return this.db.notificationJob.updateMany({ where: { id, organizationId: o, status: 'FAILED' }, data: { status: 'PENDING', attempts: 0, runAt: new Date() } });
  }
  @Get('stats') async stats(@Param('orgId') o: string) {
    const [byStatus, byService] = await Promise.all([
      this.db.appointment.groupBy({ by: ['status'], where: { organizationId: o }, _count: true }),
      this.db.appointment.groupBy({ by: ['serviceName'], where: { organizationId: o, status: { in: ['CONFIRMED', 'COMPLETED'] } }, _count: true, orderBy: { _count: { serviceName: 'desc' } }, take: 5 })]);
    return { byStatus, topServices: byService };
  }
}
@Module({ imports: [AppointmentsModule, IntegrationsModule], controllers: [OrgController, ExtraController, DataController, MediaController] })
export class OrgModule {}
