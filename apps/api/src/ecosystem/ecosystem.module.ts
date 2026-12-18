import { Body, CallHandler, CanActivate, Controller, Delete, ExecutionContext, Get, Headers, HttpCode, Injectable, Module, NestInterceptor, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsISO8601, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { tap } from 'rxjs';
import { OrgGuard, Roles } from '../auth/org.guard';
import { AppointmentsModule } from '../appointments/appointments.module';
import { EcosystemService } from './ecosystem.service';

class OrgRef { @IsString() @MaxLength(64) id: string; @IsString() @MinLength(2) @MaxLength(120) name: string }
class ConnectDto { @IsString() @MaxLength(40) code: string; @IsIn(['hilo']) partner: string; @IsObject() @ValidateNested() @Type(() => OrgRef) organization: OrgRef; @IsString() @MaxLength(300) @Matches(/^https?:\/\//) callbackUrl: string }
class AvailabilityQuery { @IsUUID() professionalId: string; @IsUUID() serviceId: string; @Matches(/^\d{4}-\d{2}-\d{2}$/) from: string; @Type(() => Number) @IsInt() @Min(1) @Max(62) days: number }
class CustomerDto { @IsString() @MinLength(2) @MaxLength(80) name: string; @Matches(/^[0-9+() -]{8,20}$/) phone: string }
class BookingDto { @IsUUID() professionalId: string; @IsUUID() serviceId: string; @IsISO8601() startsAt: string; @IsObject() @ValidateNested() @Type(() => CustomerDto) customer: CustomerDto; @IsOptional() @IsString() @MaxLength(64) reference?: string }
class CancelDto { @IsOptional() @IsString() @MaxLength(200) reason?: string }
class MoveDto { @IsISO8601() startsAt: string }
class OutcomeDto { @IsIn(['COMPLETED', 'NO_SHOW']) status: 'COMPLETED' | 'NO_SHOW' }
class ChangesQuery { @IsISO8601() after: string; @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500) limit?: number }

/** Entra la app conectada con su clave. La organización sale de la clave: nunca se acepta en el pedido. */
@Injectable()
export class EcoGuard implements CanActivate {
  constructor(private eco: EcosystemService) {}
  async canActivate(ctx: ExecutionContext) { const req = ctx.switchToHttp().getRequest(); req.eco = await this.eco.authenticate(req.headers.authorization); return true; }
}

@Controller('ecosystem/v1')
export class EcosystemConnectController {
  constructor(private eco: EcosystemService) {}
  @Post('connect') @Throttle({ default: { limit: 10, ttl: 60_000 } }) connect(@Body() b: ConnectDto) { return this.eco.connect(b); }
}

/** Contrato v1 del ecosistema. Ver docs/ecosistema.md. */
@Controller('ecosystem/v1') @UseGuards(EcoGuard) @Throttle({ default: { limit: 900, ttl: 60_000 } })
export class EcosystemController {
  constructor(private eco: EcosystemService) {}
  @Get('status') status(@Req() r: any) { return this.eco.describe(r.eco.organization); }
  @Delete('connection') off(@Req() r: any) { return this.eco.disconnect(r.eco); }
  @Get('catalog') catalog(@Req() r: any) { return this.eco.catalog(r.eco.organization); }
  @Get('availability') availability(@Req() r: any, @Query() q: AvailabilityQuery) { return this.eco.availability(r.eco.organization, q); }
  @Post('appointments') @HttpCode(200) book(@Req() r: any, @Headers('idempotency-key') key: string, @Body() b: BookingDto) { return this.eco.book(r.eco, key, b); }
  @Post('bookings/:key/void') @HttpCode(200) void(@Req() r: any, @Param('key') key: string) { return this.eco.void(r.eco, key); }
  @Get('appointments/:id') get(@Req() r: any, @Param('id', ParseUUIDPipe) id: string) { return this.eco.get(r.eco, id); }
  @Post('appointments/:id/cancel') @HttpCode(200) cancel(@Req() r: any, @Param('id', ParseUUIDPipe) id: string, @Body() b: CancelDto) { return this.eco.cancel(r.eco, id, b.reason); }
  @Post('appointments/:id/reschedule') @HttpCode(200) move(@Req() r: any, @Param('id', ParseUUIDPipe) id: string, @Body() b: MoveDto) { return this.eco.reschedule(r.eco, id, b.startsAt); }
  @Post('appointments/:id/outcome') @HttpCode(200) outcome(@Req() r: any, @Param('id', ParseUUIDPipe) id: string, @Body() b: OutcomeDto) { return this.eco.outcome(r.eco, id, b.status); }
  @Get('changes') changes(@Req() r: any, @Query() q: ChangesQuery) { return this.eco.changes(r.eco, q.after, q.limit ?? 200); }
}

@Controller('orgs/:orgId/ecosystem') @UseGuards(OrgGuard)
export class EcosystemPanelController {
  constructor(private eco: EcosystemService) {}
  @Get() panel(@Param('orgId') o: string) { return this.eco.panel(o); }
  @Post('code') @Roles('OWNER', 'ADMIN') @Throttle({ default: { limit: 10, ttl: 60_000 } }) code(@Param('orgId') o: string, @Req() r: any) { return this.eco.createCode(o, r.user.id); }
  @Delete(':id') @Roles('OWNER', 'ADMIN') revoke(@Param('orgId') o: string, @Param('id', ParseUUIDPipe) id: string, @Req() r: any) { return this.eco.revoke(o, id, r.user.id); }
}

/** Cuando cambian horarios, bloqueos, servicios o equipo desde el panel, se avisa a las apps conectadas sin tocar esos controladores. */
@Injectable()
export class AgendaTouchInterceptor implements NestInterceptor {
  constructor(private eco: EcosystemService) {}
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const req = ctx.switchToHttp().getRequest(), m = req.method !== 'GET' && /^\/orgs\/([0-9a-f-]{36})\/(hours|blocks|settings|services|professionals)\b/.exec(String(req.originalUrl ?? ''));
    return m ? next.handle().pipe(tap(() => { this.eco.touch(m[1]).catch(() => undefined); })) : next.handle();
  }
}

@Module({ imports: [AppointmentsModule], controllers: [EcosystemConnectController, EcosystemController, EcosystemPanelController], providers: [EcosystemService, EcoGuard, { provide: APP_INTERCEPTOR, useClass: AgendaTouchInterceptor }] })
export class EcosystemModule {}
